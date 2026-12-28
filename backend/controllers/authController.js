import { getDB } from "../config/database.js";
import { generateToken } from "../utils/auth.js";
import { resolveTenantContext } from "../utils/tenant.js";
import { hashPassword, verifyPassword, hashOtp, generateOtp } from "../utils/password.js";
import { queueEmail } from "../services/emailService.js";

function readJsonBody(req) {
    return new Promise((resolve, reject) => {
        let body = "";
        req.on("data", chunk => {
            body += chunk;
            if (body.length > 1_000_000) reject(new Error("Request body is too large"));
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

async function createOtpRecord(db, collectionName, user, purpose) {
    if (!isDeliverableEmail(user.email)) return { skipped: true };
    const now = new Date();
    const existing = await db.collection(collectionName).findOne({ userId: user._id });
    if (existing?.resendAt && existing.resendAt > now) return { cooldown: true };

    const otp = generateOtp();
    await db.collection(collectionName).updateOne(
        { userId: user._id },
        {
            $set: {
                purpose,
                otpHash: hashOtp(otp),
                attempts: 0,
                expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
                resendAt: new Date(now.getTime() + 60 * 1000),
                used: false,
                updatedAt: now
            },
            $setOnInsert: { userId: user._id, email: user.email, createdAt: now }
        },
        { upsert: true }
    );

    await queueEmail({
        tenantId: user.tenantId || null,
        to: user.email,
        template: "otp",
        subject: purpose === "email_verification"
            ? "Verify your EduNest email"
            : "Reset your EduNest password",
        params: { name: user.firstName || "User", otp, purpose }
    });
    return { cooldown: false };
}

function isDeliverableEmail(email) {
    const normalized = String(email || "").trim().toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)
        && !/@(?:example\.(?:com|org|net|test)|test|invalid|localhost)$/i.test(normalized);
}

export async function login(req, res) {
    try {
        const { email, password } = await readJsonBody(req);
        if (!email || !password) {
            res.writeHead(400, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Email and password are required" }));
        }

        const db = getDB();
        const user = await db.collection("users").findOne({ email: email.toLowerCase() });
        if (!user || !(await verifyPassword(password, user.password))) {
            res.writeHead(401, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Invalid email or password" }));
        }

        if (typeof user.password === "string" && !user.password.startsWith("scrypt$")) {
            await db.collection("users").updateOne(
                { _id: user._id },
                { $set: { password: await hashPassword(password, { minimumLength: 1 }), passwordMigratedAt: new Date() } }
            );
        }
        if (String(user.status).toLowerCase() !== "active") {
            res.writeHead(403, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Account is inactive. Contact Administrator." }));
        }

        const tenantContext = await resolveTenantContext(user, req);
        if (!tenantContext) {
            res.writeHead(403, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({
                success: false,
                message: "Account is not assigned to an active institute workspace"
            }));
        }
        user.tenantContext = tenantContext;

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
            success: true,
            message: "Login successful",
            token: generateToken(user),
            user: {
                id: user._id,
                userId: user.userId,
                firstName: user.firstName,
                lastName: user.lastName,
                fullName: `${user.firstName || ""} ${user.lastName || ""}`.trim(),
                email: user.email,
                role: user.role,
                referenceId: user.referenceId,
                status: user.status,
                tenantId: tenantContext.tenantId ? String(tenantContext.tenantId) : null,
                tenantRole: tenantContext.role,
                tenant: tenantContext.tenant ? {
                    id: tenantContext.tenant._id,
                    name: tenantContext.tenant.name,
                    slug: tenantContext.tenant.slug,
                    branding: tenantContext.tenant.branding || {}
                } : null
            }
        }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function signup(req, res) {
    try {
        const data = await readJsonBody(req);
        if (!data.email || !data.password || !data.fullName || !data.tenantSlug) {
            res.writeHead(400, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Name, email, password and institute workspace are required" }));
        }
        if (!isDeliverableEmail(data.email)) {
            res.writeHead(400, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Enter a valid, deliverable email address" }));
        }
        if (data.password.length < 8) {
            res.writeHead(400, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Password must be at least 8 characters" }));
        }

        const db = getDB();
        const email = data.email.toLowerCase();
        if (await db.collection("users").findOne({ email })) {
            res.writeHead(409, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Email is already registered" }));
        }
        const tenant = await db.collection("tenants").findOne({
            slug: String(data.tenantSlug).trim().toLowerCase(),
            status: "active"
        });
        if (!tenant) {
            res.writeHead(404, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Active institute workspace not found" }));
        }

        const names = String(data.fullName).trim().split(/\s+/);
        const count = await db.collection("users").countDocuments({ role: "student" });
        const user = {
            userId: `USR${Date.now().toString().slice(-6)}`,
            firstName: names[0] || "",
            lastName: names.slice(1).join(" "),
            mobile: data.mobile || "",
            email,
            gender: data.gender || "",
            password: await hashPassword(data.password),
            role: "student",
            referenceId: `STU${String(count + 1).padStart(3, "0")}`,
            status: "Pending",
            emailVerified: false,
            tenantId: tenant._id,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };
        const result = await db.collection("users").insertOne(user);
        await db.collection("memberships").insertOne({
            tenantId: tenant._id,
            userId: result.insertedId,
            role: "student",
            status: "active",
            isPrimary: true,
            createdAt: new Date(),
            updatedAt: new Date()
        });
        await createOtpRecord(db, "emailVerifications", { ...user, _id: result.insertedId }, "email_verification");

        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
            success: true,
            message: "Account created. Verify your email before logging in.",
            insertedId: result.insertedId
        }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function requestEmailVerification(req, res) {
    try {
        const { email } = await readJsonBody(req);
        const db = getDB();
        const user = await db.collection("users").findOne({ email: String(email || "").toLowerCase() });
        if (user) await createOtpRecord(db, "emailVerifications", user, "email_verification");
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: true, message: "If the account exists, an OTP has been queued" }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function verifyEmail(req, res) {
    try {
        const { email, otp } = await readJsonBody(req);
        const db = getDB();
        const user = await db.collection("users").findOne({ email: String(email || "").toLowerCase() });
        if (!user) return invalidOtp(res);
        const record = await db.collection("emailVerifications").findOne({ userId: user._id, used: false });
        if (!record || record.expiresAt <= new Date() || record.attempts >= 5) return invalidOtp(res);
        if (record.otpHash !== hashOtp(String(otp || ""))) {
            await db.collection("emailVerifications").updateOne(
                { _id: record._id },
                { $inc: { attempts: 1 }, $set: { updatedAt: new Date() } }
            );
            return invalidOtp(res);
        }
        await db.collection("users").updateOne(
            { _id: user._id },
            { $set: { emailVerified: true, status: "Active", updatedAt: new Date() } }
        );
        await db.collection("emailVerifications").updateOne(
            { _id: record._id },
            { $set: { used: true, usedAt: new Date() } }
        );
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: true, message: "Email verified successfully" }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function requestPasswordReset(req, res) {
    try {
        const { email } = await readJsonBody(req);
        const db = getDB();
        const user = await db.collection("users").findOne({ email: String(email || "").toLowerCase() });
        if (user) await createOtpRecord(db, "passwordResets", user, "password_reset");
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: true, message: "If the account exists, a password reset OTP has been queued" }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function resetPassword(req, res) {
    try {
        const { email, otp, newPassword } = await readJsonBody(req);
        if (typeof newPassword !== "string" || newPassword.length < 8) {
            res.writeHead(400, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Password must be at least 8 characters" }));
        }
        const db = getDB();
        const user = await db.collection("users").findOne({ email: String(email || "").toLowerCase() });
        if (!user) return invalidOtp(res);
        const record = await db.collection("passwordResets").findOne({ userId: user._id, used: false });
        if (!record || record.expiresAt <= new Date() || record.attempts >= 5) return invalidOtp(res);
        if (record.otpHash !== hashOtp(String(otp || ""))) {
            await db.collection("passwordResets").updateOne(
                { _id: record._id },
                { $inc: { attempts: 1 }, $set: { updatedAt: new Date() } }
            );
            return invalidOtp(res);
        }
        await db.collection("users").updateOne(
            { _id: user._id },
            { $set: { password: await hashPassword(newPassword), passwordChangedAt: new Date() } }
        );
        await db.collection("passwordResets").updateOne(
            { _id: record._id },
            { $set: { used: true, usedAt: new Date() } }
        );
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: true, message: "Password reset successfully" }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

function invalidOtp(res) {
    res.writeHead(400, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: false, message: "Invalid or expired OTP" }));
}
