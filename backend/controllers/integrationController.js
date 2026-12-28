import crypto from "crypto";
import { ObjectId } from "mongodb";
import { getRawDB } from "../config/database.js";

export async function listSubscriptionPlans(req, res) {
    const db = getRawDB();
    const plans = await db.collection("subscriptionPlans").find({ active: true }).sort({ sortOrder: 1 }).toArray();
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: true, plans }));
}

export async function getTenantEntitlements(req, res, user) {
    const db = getRawDB();
    const tenant = await db.collection("tenants").findOne({ _id: user.tenantContext.tenantId });
    const subscription = tenant?.subscription || { planCode: "trial", status: "trial" };
    const plan = await db.collection("subscriptionPlans").findOne({ code: subscription.planCode });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
        success: true,
        subscription,
        entitlements: plan?.entitlements || {
            students: 100,
            teachers: 20,
            storageMb: 500,
            liveClasses: true
        }
    }));
}

export async function createSubscription(req, res, user) {
    res.writeHead(503, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
        success: false,
        message: "Razorpay Subscriptions is not configured. The institute subscription API is ready for configured credentials."
    }));
}

export async function createLiveKitToken(req, res, user) {
    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;
    if (!apiKey || !apiSecret) {
        res.writeHead(503, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ success: false, message: "LiveKit is not configured" }));
    }
    try {
        const body = await readJson(req);
        const db = getRawDB();
        const sessionId = ObjectId.isValid(body.sessionId) ? new ObjectId(body.sessionId) : body.sessionId;
        const session = await db.collection("liveSessions").findOne({
            _id: sessionId,
            tenantId: user.tenantContext.tenantId
        });
        if (!session) {
            res.writeHead(404, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Live class not found" }));
        }

        const now = Math.floor(Date.now() / 1000);
        const identity = `${user.tenantContext.role}_${String(user._id)}`;
        const isTeacher = ["teacher", "admin", "institute_owner"].includes(user.tenantContext.role);
        const header = base64Url({ alg: "HS256", typ: "JWT" });
        const payload = base64Url({
            iss: apiKey,
            sub: identity,
            iat: now,
            exp: now + 3600,
            video: {
                room: String(session._id),
                roomJoin: true,
                canPublish: isTeacher,
                canPublishData: true,
                roomAdmin: isTeacher
            }
        });
        const signature = base64UrlRaw(
            crypto.createHmac("sha256", apiSecret).update(`${header}.${payload}`).digest()
        );
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
            success: true,
            token: `${header}.${payload}.${signature}`,
            roomName: String(session._id),
            configured: true
        }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function createCloudinarySignature(req, res, user) {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !apiSecret) {
        res.writeHead(503, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ success: false, message: "Cloudinary is not configured" }));
    }
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = `edunest/tenants/${String(user.tenantContext.tenantId)}`;
    const signedPayload = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
    const signature = crypto.createHash("sha1").update(signedPayload).digest("hex");
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: true, cloudName, apiKey, timestamp, folder, signature }));
}

export async function aiAssistant(req, res, user) {
    const body = await readJson(req);
    const query = String(body.message || "").trim().slice(0, 1000);
    if (!query) {
        res.writeHead(400, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ success: false, message: "Message is required" }));
    }

    const db = getRawDB();
    const articles = await db.collection("supportKnowledgeBase").find({
        tenantId: { $in: [null, user.tenantContext.tenantId] },
        $or: [
            { roles: { $in: [user.role, "all"] } },
            { roles: { $exists: false } }
        ]
    }).limit(20).toArray();
    const words = query.toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length > 3);
    const ranked = articles.map(article => ({
        article,
        score: words.reduce((score, word) =>
            score + (String(article.title + " " + article.content).toLowerCase().includes(word) ? 1 : 0), 0)
    })).filter(item => item.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);

    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
        success: true,
        answer: ranked.length
            ? ranked.map(item => item.article.content).join("\n\n")
            : "I could not find a verified help article for that request. Please contact your institute administrator.",
        articles: ranked.map(item => ({
            id: item.article._id,
            title: item.article.title,
            slug: item.article.slug
        })),
        aiProviderEnabled: Boolean(process.env.AI_API_KEY),
        tenantScoped: true
    }));
}

function readJson(req) {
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

function base64Url(value) {
    return Buffer.from(typeof value === "string" ? value : JSON.stringify(value))
        .toString("base64")
        .replace(/=/g, "")
        .replace(/\+/g, "-")
        .replace(/\//g, "_");
}

function base64UrlRaw(buffer) {
    return buffer.toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
