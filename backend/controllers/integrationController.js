import crypto, { randomUUID } from "crypto";
import { ObjectId } from "mongodb";
import { getRawDB } from "../config/database.js";
import { generateGroundedAnswer } from "../services/aiProvider.js";
import { checkCreateEntitlement } from "../utils/entitlements.js";
import { isCloudinaryProfileUrl } from "../utils/cloudinaryProfile.js";

const assistantRequests = new Map();

export async function listSubscriptionPlans(req, res) {
    const db = getRawDB();
    const plans = await db.collection("subscriptionPlans").find({ active: true }).sort({ sortOrder: 1 }).toArray();
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
        success: true,
        plans: plans.map(({ code, name, description, amount, currency, interval, entitlements, features, sortOrder }) => ({
            code, name, description, amount, currency, interval, entitlements, features, sortOrder
        }))
    }));
}

export async function getTenantEntitlements(req, res, user) {
    const db = getRawDB();
    const tenant = await db.collection("tenants").findOne({ _id: user.tenantContext.tenantId });
    const subscription = tenant?.subscription || { planCode: "trial", status: "trial" };
    const plan = await db.collection("subscriptionPlans").findOne({ code: subscription.planCode });
    const status = String(subscription.status || "trial").toLowerCase();
    const entitled = ["trial", "active", "past_due"].includes(status);
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
        success: true,
        subscription,
        access: entitled ? "enabled" : "restricted",
        entitlements: entitled ? (plan?.entitlements || {
            students: 100,
            teachers: 20,
            storageMb: 500,
            liveClasses: true
        }) : {
            students: 0,
            teachers: 0,
            storageMb: 0,
            liveClasses: false,
            dataExport: true
        }
    }));
}

export async function createSubscription(req, res, user) {
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
        res.writeHead(503, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ success: false, message: "Razorpay is not configured" }));
    }
    try {
        const body = await readJson(req);
        const code = String(body.planCode || "").trim();
        const db = getRawDB();
        const tenantId = user.tenantContext.tenantId;
        const plan = await db.collection("subscriptionPlans").findOne({ code, active: true });
        if (!plan || !plan.razorpayPlanId || !Number.isFinite(Number(plan.amount)) || Number(plan.amount) <= 0) {
            res.writeHead(400, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Plan is unavailable for online billing" }));
        }
        const existing = await db.collection("subscriptions").findOne({
            tenantId,
            status: { $in: ["created", "authenticated", "active", "pending", "halted"] }
        });
        if (existing) {
            res.writeHead(409, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "An active or pending subscription already exists" }));
        }

        const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");
        const providerResponse = await fetch("https://api.razorpay.com/v1/subscriptions", {
            method: "POST",
            headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
            body: JSON.stringify({
                plan_id: plan.razorpayPlanId,
                total_count: Number(plan.totalBillingCycles || 120),
                customer_notify: 1,
                notes: {
                    tenantId: String(tenantId),
                    planCode: plan.code,
                    purpose: "edunest_subscription"
                }
            })
        });
        const providerSubscription = await providerResponse.json();
        if (!providerResponse.ok || !providerSubscription.id) {
            res.writeHead(502, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Razorpay subscription creation failed" }));
        }
        const now = new Date();
        await db.collection("subscriptions").insertOne({
            tenantId,
            planCode: plan.code,
            provider: "razorpay",
            providerSubscriptionId: providerSubscription.id,
            status: providerSubscription.status || "created",
            currency: plan.currency || "INR",
            amount: Number(plan.amount),
            createdAt: now,
            updatedAt: now
        });
        await db.collection("tenants").updateOne(
            { _id: tenantId },
            {
                $set: {
                    "subscription.planCode": plan.code,
                    "subscription.status": providerSubscription.status || "created",
                    "subscription.providerSubscriptionId": providerSubscription.id,
                    "subscription.currentPeriodEnd": providerSubscription.current_end
                        ? new Date(providerSubscription.current_end * 1000)
                        : null,
                    updatedAt: now
                }
            }
        );
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
            success: true,
            subscriptionId: providerSubscription.id,
            shortUrl: providerSubscription.short_url,
            keyId: process.env.RAZORPAY_KEY_ID,
            status: providerSubscription.status || "created"
        }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function cancelSubscription(req, res, user) {
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
        return sendJson(res, 503, { success: false, message: "Razorpay is not configured" });
    }
    try {
        const db = getRawDB();
        const tenantId = user.tenantContext.tenantId;
        const tenant = await db.collection("tenants").findOne({ _id: tenantId });
        const providerSubscriptionId = tenant?.subscription?.providerSubscriptionId;
        if (!providerSubscriptionId) {
            return sendJson(res, 404, { success: false, message: "No provider subscription is linked to this institute" });
        }
        const subscription = await db.collection("subscriptions").findOne({ tenantId, providerSubscriptionId });
        if (!subscription || ["cancelled", "expired"].includes(String(subscription.status || "").toLowerCase())) {
            return sendJson(res, 409, { success: false, message: "This subscription cannot be cancelled" });
        }

        const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");
        const response = await fetch(
            `https://api.razorpay.com/v1/subscriptions/${encodeURIComponent(providerSubscriptionId)}/cancel`,
            {
                method: "POST",
                headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
                body: JSON.stringify({ cancel_at_cycle_end: 1 })
            }
        );
        const providerSubscription = await response.json();
        if (!response.ok || !providerSubscription.id) {
            return sendJson(res, 502, { success: false, message: "Razorpay could not schedule subscription cancellation" });
        }

        const now = new Date();
        const status = providerSubscription.status || subscription.status;
        await db.collection("subscriptions").updateOne(
            { _id: subscription._id, tenantId },
            { $set: { status, cancelAtCycleEnd: true, updatedAt: now } }
        );
        await db.collection("tenants").updateOne(
            { _id: tenantId },
            { $set: { "subscription.status": status, "subscription.cancelAtCycleEnd": true, updatedAt: now } }
        );
        return sendJson(res, 200, { success: true, status, cancelAtCycleEnd: true });
    } catch (error) {
        return sendJson(res, 500, { success: false, message: error.message });
    }
}

export async function createLiveKitToken(req, res, user) {
    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;
    const serverUrl = String(process.env.LIVEKIT_URL || "").trim();
    if (!apiKey || !apiSecret || !/^wss?:\/\//i.test(serverUrl)) {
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

        const role = String(user.tenantContext.role || "").toLowerCase();
        const admin = ["admin", "institute_owner"].includes(role);
        const teacher = role === "teacher";
        const studentRole = role === "student";
        let authorized = admin;
        if (teacher) {
            const teacherRecord = await db.collection("teachers").findOne({
                tenantId: user.tenantContext.tenantId,
                $or: [
                    ...(user.referenceId ? [{ teacherId: String(user.referenceId) }] : []),
                    ...(user.email ? [{ email: String(user.email).toLowerCase() }] : [])
                ]
            });
            const teacherIds = [user.referenceId, teacherRecord?.teacherId, teacherRecord?._id ? String(teacherRecord._id) : null]
                .filter(Boolean)
                .map(String);
            authorized = Boolean(teacherRecord) && (
                teacherIds.includes(String(session.teacherId || ""))
                || String(session.createdBy || "") === String(user._id)
            );
        } else if (studentRole) {
            const studentRecord = await db.collection("students").findOne({
                tenantId: user.tenantContext.tenantId,
                $or: [
                    ...(user.referenceId ? [{ studentId: String(user.referenceId) }] : []),
                    ...(user.email ? [{ email: String(user.email).toLowerCase() }] : [])
                ]
            });
            const studentIds = [user.referenceId, studentRecord?.studentId, studentRecord?._id ? String(studentRecord._id) : null]
                .filter(Boolean)
                .map(String);
            const participantIds = Array.isArray(session.participantIds)
                ? session.participantIds.map(String)
                : [];
            authorized = Boolean(studentRecord) && (
                (session.batchId && String(studentRecord.batchId) === String(session.batchId))
                || (session.courseId && String(studentRecord.courseId) === String(session.courseId))
                || studentIds.some(id => participantIds.includes(id))
            );
        }
        if (!authorized || !["scheduled", "active", "live"].includes(String(session.status || "").toLowerCase())) {
            res.writeHead(403, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "You are not allowed to join this class" }));
        }

        const startAt = session.startAt ? new Date(session.startAt).getTime() : null;
        const endAt = session.endAt ? new Date(session.endAt).getTime() : null;
        const nowMs = Date.now();
        if (studentRole && (
            (startAt && nowMs < startAt - 15 * 60 * 1000)
            || (endAt && nowMs > endAt)
        )) {
            res.writeHead(409, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "This class is not currently open for students" }));
        }

        const now = Math.floor(Date.now() / 1000);
        const identity = `${role}_${String(user._id)}`;
        const roomName = String(session.roomName || session._id);
        const canPublish = teacher || admin || (studentRole && session.settings?.studentsCanPublishAudioVideo === true);
        const header = base64Url({ alg: "HS256", typ: "JWT" });
        const payload = base64Url({
            iss: apiKey,
            sub: identity,
            iat: now,
            exp: now + 3600,
            video: {
                room: roomName,
                roomJoin: true,
                canPublish,
                canPublishData: true,
                roomAdmin: teacher || admin
            }
        });
        const signature = base64UrlRaw(
            crypto.createHmac("sha256", apiSecret).update(`${header}.${payload}`).digest()
        );
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
            success: true,
            token: `${header}.${payload}.${signature}`,
            roomName,
            serverUrl,
            canPublish,
            configured: true
        }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function listLiveSessions(req, res, user) {
    const db = getRawDB();
    const tenantId = user.tenantContext.tenantId;
    const role = String(user.tenantContext.role || "").toLowerCase();
    let filter = { tenantId };

    if (role === "teacher") {
        const teacher = await findUserRecord(db, "teachers", "teacherId", user);
        const teacherIds = teacher
            ? [user.referenceId, teacher.teacherId, String(teacher._id)].filter(Boolean).map(String)
            : [];
        if (!teacherIds.length) return sendJson(res, 200, { success: true, sessions: [] });
        filter = { tenantId, $or: [{ teacherId: { $in: teacherIds } }, { createdBy: String(user._id) }] };
    } else if (role === "student") {
        const student = await findUserRecord(db, "students", "studentId", user);
        if (!student) return sendJson(res, 200, { success: true, sessions: [] });
        const studentIds = [user.referenceId, student.studentId, String(student._id)].filter(Boolean).map(String);
        const scope = [{ participantIds: { $in: studentIds } }];
        if (student.batchId) scope.push({ batchId: String(student.batchId) });
        if (student.courseId) scope.push({ courseId: String(student.courseId) });
        filter = { tenantId, $or: scope };
    } else if (!["admin", "institute_owner"].includes(role)) {
        return sendJson(res, 403, { success: false, message: "Classroom access is not available for this role" });
    }

    const sessions = await db.collection("liveSessions").find(filter)
        .sort({ startAt: 1 }).limit(100).toArray();
    return sendJson(res, 200, {
        success: true,
        sessions: sessions.map(session => ({
            _id: session._id,
            title: session.title,
            courseId: session.courseId || null,
            batchId: session.batchId || null,
            teacherId: session.teacherId || null,
            status: session.status,
            startAt: session.startAt,
            endAt: session.endAt
        }))
    });
}

export async function createLiveSession(req, res, user) {
    const entitlement = await checkCreateEntitlement(user, "liveClasses");
    if (!entitlement.allowed) return sendJson(res, 403, { success: false, message: entitlement.message });

    try {
        const body = await readJson(req);
        const title = String(body.title || "").trim();
        const startAt = new Date(body.startAt);
        const endAt = new Date(body.endAt);
        const now = Date.now();
        if (!title || title.length > 160 || !Number.isFinite(startAt.getTime())
            || !Number.isFinite(endAt.getTime()) || startAt.getTime() < now - 10 * 60_000
            || endAt <= startAt || endAt.getTime() - startAt.getTime() > 8 * 60 * 60_000) {
            return sendJson(res, 400, { success: false, message: "Enter a valid class title, start time, and end time (maximum 8 hours)" });
        }

        const db = getRawDB();
        const tenantId = user.tenantContext.tenantId;
        const role = String(user.tenantContext.role || "").toLowerCase();
        const courseId = String(body.courseId || "").trim();
        const batchId = String(body.batchId || "").trim();
        if (!courseId && !batchId) {
            return sendJson(res, 400, { success: false, message: "Select a course or batch for this class" });
        }
        if (courseId && !await findTenantRecord(db, "courses", "courseId", courseId, tenantId)) {
            return sendJson(res, 400, { success: false, message: "Selected course was not found in this institute" });
        }
        if (batchId && !await findTenantRecord(db, "batches", "batchId", batchId, tenantId)) {
            return sendJson(res, 400, { success: false, message: "Selected batch was not found in this institute" });
        }

        let teacher;
        if (role === "teacher") {
            teacher = await findUserRecord(db, "teachers", "teacherId", user);
            if (!teacher) return sendJson(res, 403, { success: false, message: "Teacher profile is not linked to this account" });
        } else {
            const requestedTeacherId = String(body.teacherId || "").trim();
            if (!requestedTeacherId) return sendJson(res, 400, { success: false, message: "Select a teacher for this class" });
            teacher = await findTenantRecord(db, "teachers", "teacherId", requestedTeacherId, tenantId);
            if (!teacher) return sendJson(res, 400, { success: false, message: "Selected teacher was not found in this institute" });
        }

        const teacherId = String(teacher.teacherId || teacher._id);
        const roomName = `edunest_${String(tenantId)}_${randomUUID().replace(/-/g, "")}`;
        const session = {
            tenantId,
            title,
            roomName,
            teacherId,
            courseId: courseId || null,
            batchId: batchId || null,
            status: "scheduled",
            startAt,
            endAt,
            createdBy: String(user._id),
            createdAt: new Date(),
            updatedAt: new Date()
        };
        const result = await db.collection("liveSessions").insertOne(session);
        return sendJson(res, 201, { success: true, session: { ...session, _id: result.insertedId } });
    } catch (error) {
        return sendJson(res, 400, { success: false, message: error.message });
    }
}

export async function endLiveKitSession(req, res, user, sessionId) {
    if (!ObjectId.isValid(sessionId)) {
        res.writeHead(400, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ success: false, message: "Invalid class identifier" }));
    }
    const db = getRawDB();
    const session = await db.collection("liveSessions").findOne({
        _id: new ObjectId(sessionId),
        tenantId: user.tenantContext.tenantId
    });
    if (!session) {
        res.writeHead(404, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ success: false, message: "Live class not found" }));
    }
    const role = String(user.tenantContext.role || "").toLowerCase();
    let allowed = ["admin", "institute_owner"].includes(role);
    if (role === "teacher") {
        const teacher = await db.collection("teachers").findOne({
            tenantId: user.tenantContext.tenantId,
            $or: [
                ...(user.referenceId ? [{ teacherId: String(user.referenceId) }] : []),
                ...(user.email ? [{ email: String(user.email).toLowerCase() }] : [])
            ]
        });
        allowed = Boolean(teacher) && (
            String(session.teacherId || "") === String(teacher.teacherId || user.referenceId || "")
            || String(session.createdBy || "") === String(user._id)
        );
    }
    if (!allowed) {
        res.writeHead(403, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ success: false, message: "Only the assigned teacher or an institute admin can end this class" }));
    }
    const now = new Date();
    await db.collection("liveSessions").updateOne(
        { _id: session._id, tenantId: user.tenantContext.tenantId, status: { $in: ["scheduled", "active", "live"] } },
        { $set: { status: "ended", endedAt: now, endedBy: String(user._id), updatedAt: now } }
    );
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: true, status: "ended" }));
}

export async function createCloudinarySignature(req, res, user) {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !apiSecret) {
        res.writeHead(503, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ success: false, message: "Cloudinary is not configured" }));
    }

    const role = String(user.tenantContext.role || "").toLowerCase();
    if (!["admin", "institute_owner", "teacher", "student"].includes(role)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ success: false, message: "Upload is not allowed for this role" }));
    }
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = `edunest/tenants/${String(user.tenantContext.tenantId)}/profiles`;
    const publicId = String(user._id);
    const params = {
        allowed_formats: "jpg,png,webp",
        folder,
        overwrite: "true",
        public_id: publicId,
        timestamp
    };
    const signedPayload = Object.keys(params).sort()
        .map(key => `${key}=${params[key]}`)
        .join("&") + apiSecret;
    const signature = crypto.createHash("sha1").update(signedPayload).digest("hex");
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
        success: true,
        cloudName,
        apiKey,
        timestamp,
        folder,
        publicId,
        allowedFormats: ["jpg", "png", "webp"],
        maxBytes: 5 * 1024 * 1024,
        signature
    }));
}

export async function getCloudinaryProfile(req, res, user) {
    const db = getRawDB();
    const asset = await db.collection("mediaAssets").findOne({
        tenantId: user.tenantContext.tenantId,
        ownerUserId: String(user._id),
        purpose: "profile"
    });
    return sendJson(res, 200, { success: true, secureUrl: asset?.secureUrl || null });
}

export async function registerCloudinaryAsset(req, res, user) {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiSecret) {
        res.writeHead(503, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ success: false, message: "Cloudinary is not configured" }));
    }
    try {
        const body = await readJson(req);
        const publicId = String(body.publicId || "");
        const format = String(body.format || "").toLowerCase();
        const version = String(body.version || "");
        const signature = String(body.signature || "");
        const folder = `edunest/tenants/${String(user.tenantContext.tenantId)}/profiles`;
        const expectedPublicId = `${folder}/${String(user._id)}`;
        if (publicId !== expectedPublicId || !["jpg", "png", "webp"].includes(format)
            || !/^\d+$/.test(version)
            || !isCloudinaryProfileUrl(body.secureUrl, {
                cloudName,
                publicId: expectedPublicId,
                version,
                format
            })) {
            res.writeHead(400, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Invalid Cloudinary asset response" }));
        }
        const expected = crypto.createHash("sha1")
            .update(`public_id=${publicId}&version=${version}${apiSecret}`)
            .digest("hex");
        const expectedBuffer = Buffer.from(expected);
        const actualBuffer = Buffer.from(signature);
        if (expectedBuffer.length !== actualBuffer.length
            || !crypto.timingSafeEqual(expectedBuffer, actualBuffer)) {
            res.writeHead(400, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Invalid Cloudinary response signature" }));
        }

        const db = getRawDB();
        const now = new Date();
        await db.collection("mediaAssets").updateOne(
            { tenantId: user.tenantContext.tenantId, ownerUserId: String(user._id), purpose: "profile" },
            {
                $set: {
                    publicId,
                    secureUrl: body.secureUrl,
                    format,
                    provider: "cloudinary",
                    purpose: "profile",
                    updatedAt: now
                },
                $setOnInsert: { tenantId: user.tenantContext.tenantId, ownerUserId: String(user._id), createdAt: now }
            },
            { upsert: true }
        );
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: true, secureUrl: body.secureUrl }));
    } catch (error) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function aiAssistant(req, res, user) {
    const body = await readJson(req);
    const query = String(body.message || "").trim().slice(0, 1000);
    if (!query) {
        res.writeHead(400, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ success: false, message: "Message is required" }));
    }

    const db = getRawDB();
    const now = Date.now();
    const bucket = assistantRequests.get(String(user._id)) || { count: 0, resetAt: now + 60_000 };
    if (now >= bucket.resetAt) {
        bucket.count = 0;
        bucket.resetAt = now + 60_000;
    }
    bucket.count++;
    assistantRequests.set(String(user._id), bucket);
    if (bucket.count > 20) {
        res.writeHead(429, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ success: false, message: "Assistant rate limit exceeded" }));
    }
    for (const [key, value] of assistantRequests) {
        if (value.resetAt < now) assistantRequests.delete(key);
    }

    const role = String(user.tenantContext.role || "").toLowerCase();
    const articles = await db.collection("supportKnowledgeBase").find({
        tenantId: { $in: [null, user.tenantContext.tenantId] },
        $or: [
            { roles: { $in: [role, "all"] } },
            { roles: { $exists: false } }
        ]
    }).limit(20).toArray();
    const words = query.toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length > 3);
    const ranked = articles.map(article => ({
        article,
        score: words.reduce((score, word) =>
            score + (String(article.title + " " + article.content).toLowerCase().includes(word) ? 1 : 0), 0)
    })).filter(item => item.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);

    let verifiedContext = "";
    if (role === "student" && /\b(my|mine|pending|due|fee|fees|payment|attendance|class)\b/i.test(query)) {
        const studentClauses = [];
        if (user.referenceId) studentClauses.push({ studentId: String(user.referenceId) });
        if (user.email) studentClauses.push({ email: String(user.email).toLowerCase() });
        const student = studentClauses.length
            ? await db.collection("students").findOne({
                tenantId: user.tenantContext.tenantId,
                $or: studentClauses
            })
            : null;
        if (student && /\b(fee|fees|payment|pending|due)\b/i.test(query)) {
            const studentIds = [user.referenceId, student.studentId, String(student._id)].filter(Boolean).map(String);
            const fees = await db.collection("fees").find({
                tenantId: user.tenantContext.tenantId,
                $or: [
                    { studentId: { $in: studentIds } },
                    { studentEmail: String(user.email || "").toLowerCase() }
                ]
            }).limit(50).toArray();
            const due = fees.reduce((sum, fee) => sum + Math.max(0,
                Number(fee.pendingAmount ?? fee.dueFee
                    ?? Number(fee.totalFees ?? fee.totalFee ?? fee.amount ?? 0)
                        - Number(fee.paidAmount ?? fee.paidFee ?? 0))
            ), 0);
            verifiedContext = `Your account has ${fees.length} fee record(s) and a total outstanding amount of ${due}.`;
        } else if (student && /\b(attendance)\b/i.test(query)) {
            const attendance = await db.collection("attendance").find({
                tenantId: user.tenantContext.tenantId,
                studentId: { $in: [user.referenceId, student.studentId, String(student._id)].filter(Boolean).map(String) }
            }).limit(500).toArray();
            verifiedContext = `Your account has ${attendance.length} attendance record(s).`;
        }
    }
    const fallbackAnswer = ranked.length
        ? ranked.map(item => item.article.content).join("\n\n")
        : "I could not find a verified help article for that request. Please contact your institute administrator.";
    let answer = fallbackAnswer;
    let fallback = false;
    if (process.env.AI_API_KEY) {
        try {
            answer = await generateGroundedAnswer({
                query,
                role,
                articles: ranked.map(item => item.article),
                verifiedContext
            }) || fallbackAnswer;
        } catch (error) {
            console.error("AI provider unavailable:", error.message);
            fallback = true;
        }
    }

    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
        success: true,
        answer,
        fallback,
        articles: ranked.map(item => ({
            id: item.article._id,
            title: item.article.title,
            slug: item.article.slug
        })),
        aiProviderEnabled: Boolean(process.env.AI_API_KEY && process.env.AI_API_URL && process.env.AI_MODEL),
        tenantScoped: true
    }));
}

async function findUserRecord(db, collectionName, referenceField, user) {
    const clauses = [];
    if (user.referenceId) {
        clauses.push({ [referenceField]: String(user.referenceId) });
        if (ObjectId.isValid(String(user.referenceId))) {
            clauses.push({ _id: new ObjectId(String(user.referenceId)) });
        }
    }
    if (user.email) clauses.push({ email: String(user.email).toLowerCase() });
    if (!clauses.length) return null;
    return db.collection(collectionName).findOne({
        tenantId: user.tenantContext.tenantId,
        $or: clauses
    });
}

async function findTenantRecord(db, collectionName, referenceField, reference, tenantId) {
    const clauses = [{ [referenceField]: String(reference) }];
    if (ObjectId.isValid(String(reference))) clauses.push({ _id: new ObjectId(String(reference)) });
    return db.collection(collectionName).findOne({ tenantId, $or: clauses });
}

function sendJson(res, status, payload) {
    res.writeHead(status, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(payload));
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
