import crypto from "crypto";
import { ObjectId } from "mongodb";
import { getDB, getRawDB } from "../config/database.js";
import { hashPassword } from "../utils/password.js";
import { queueEmail } from "../services/emailService.js";
import { generateOtp, hashOtp } from "../utils/password.js";

function slugify(value) {
    return String(value || "")
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 80);
}

function readBody(req) {
    return new Promise((resolve, reject) => {
        let body = "";
        req.on("data", chunk => {
            body += chunk;
            if (body.length > 1_000_000) {
                reject(new Error("Request body is too large"));
            }
        });
        req.on("end", () => {
            try {
                resolve(body ? JSON.parse(body) : {});
            } catch {
                reject(new Error("Invalid JSON body"));
            }
        });
        req.on("error", reject);
    });
}

export async function registerInstitute(req, res) {
    try {
        const data = await readBody(req);
        const db = getRawDB();
        const name = String(data.name || "").trim();
        const slug = slugify(data.slug || name);
        const email = String(data.email || "").trim().toLowerCase();
        const password = String(data.password || "");
        const fullName = String(data.fullName || "").trim();

        if (!name || !slug || !email || !password || !fullName) {
            res.writeHead(400, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({
                success: false,
                message: "Institute name, slug, owner name, email and password are required"
            }));
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
            || /@(?:example\.(?:com|org|net|test)|test|invalid|localhost)$/i.test(email)) {
            res.writeHead(400, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Enter a valid, deliverable owner email address" }));
        }
        if (password.length < 8) {
            res.writeHead(400, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Password must be at least 8 characters" }));
        }

        const existingTenant = await db.collection("tenants").findOne({
            $or: [{ slug }, { "contact.email": email }]
        });
        if (existingTenant) {
            res.writeHead(409, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({
                success: false,
                message: "An institute with this slug or email already exists"
            }));
        }

        const existingUser = await db.collection("users").findOne({ email });
        if (existingUser) {
            res.writeHead(409, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Email is already registered" }));
        }

        const now = new Date();
        const tenantResult = await db.collection("tenants").insertOne({
            name,
            slug,
            status: "pending_verification",
            isDefault: false,
            branding: {
                logoUrl: "",
                primaryColor: "#0d6efd",
                secondaryColor: "#6c757d"
            },
            contact: {
                email,
                phone: String(data.phone || "").trim()
            },
            settings: {},
            subscription: {
                planCode: "trial",
                status: "trial",
                trialEndsAt: new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000)
            },
            createdAt: now,
            updatedAt: now
        });

        const names = fullName.split(/\s+/);
        const userResult = await db.collection("users").insertOne({
            userId: `USR${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
            firstName: names[0] || "",
            lastName: names.slice(1).join(" "),
            email,
            mobile: String(data.phone || "").trim(),
            password: await hashPassword(password),
            role: "institute_owner",
            status: "Pending",
            tenantId: tenantResult.insertedId,
            emailVerified: false,
            createdAt: now,
            updatedAt: now
        });

        await db.collection("memberships").insertOne({
            tenantId: tenantResult.insertedId,
            userId: userResult.insertedId,
            role: "institute_owner",
            status: "active",
            isPrimary: true,
            createdAt: now,
            updatedAt: now
        });

        const otp = generateOtp();
        await db.collection("emailVerifications").insertOne({
            userId: userResult.insertedId,
            tenantId: tenantResult.insertedId,
            email,
            purpose: "email_verification",
            otpHash: hashOtp(otp),
            attempts: 0,
            expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
            resendAt: new Date(now.getTime() + 60 * 1000),
            used: false,
            createdAt: now,
            updatedAt: now
        });
        await queueEmail({
            tenantId: tenantResult.insertedId,
            to: email,
            subject: "Verify your EduNest email",
            template: "otp",
            params: { name: fullName, otp, purpose: "email_verification" }
        });

        await db.collection("auditLogs").insertOne({
            event: "institute.registered",
            tenantId: tenantResult.insertedId,
            actorUserId: userResult.insertedId,
            result: "success",
            metadata: { slug },
            createdAt: now
        });

        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
            success: true,
            message: "Institute registration submitted for verification",
            tenant: { id: tenantResult.insertedId, name, slug },
            verificationRequired: true
        }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function listTenants(req, res) {
    const db = getRawDB();
    const tenants = await db.collection("tenants")
        .find({})
        .sort({ createdAt: -1 })
        .toArray();
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: true, tenants }));
}

export async function getCurrentTenant(req, res, user) {
    const context = user.tenantContext;
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
        success: true,
        tenant: context?.tenant || null,
        role: context?.role || null,
        membership: context?.membership || null
    }));
}

export async function updateTenantStatus(req, res, tenantId) {
    try {
        const data = await readBody(req);
        const status = String(data.status || "");
        if (!["active", "pending_verification", "suspended", "archived"].includes(status)) {
            res.writeHead(400, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Invalid tenant status" }));
        }
        const db = getRawDB();
        const result = await db.collection("tenants").updateOne(
            { _id: new ObjectId(tenantId) },
            { $set: { status, updatedAt: new Date() } }
        );
        if (!result.matchedCount) {
            res.writeHead(404, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Tenant not found" }));
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: true, status }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}
