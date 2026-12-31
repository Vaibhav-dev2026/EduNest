import "dotenv/config";
import { MongoClient, ObjectId } from "mongodb";
import { generateToken } from "../utils/auth.js";

const uri = process.env.MONGODB_URI || "";
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?(?:\/|$)/i.test(uri)) {
    throw new Error("API smoke tests are limited to a local MongoDB URI");
}

const baseUrl = process.env.TEST_API_URL || "http://localhost:5000";
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 3000 });
const results = [];

async function request(name, path, init, expectedStatus, validate = null) {
    const response = await fetch(`${baseUrl}${path}`, init);
    const body = await response.json().catch(() => null);
    const bodyPassed = !validate || validate(body);
    const passed = response.status === expectedStatus && bodyPassed;
    results.push({
        name,
        status: response.status,
        expectedStatus,
        passed
    });
    if (!passed) {
        console.error(`${name}: expected ${expectedStatus}, received ${response.status}`);
    }
}

try {
    await client.connect();
    const db = client.db(process.env.DB_NAME || "edunest");
    const users = await db.collection("users").find({
        role: { $in: ["admin", "student"] },
        status: "Active"
    }, {
        projection: { role: 1, tenantId: 1, referenceId: 1 }
    }).toArray();
    const admin = users.find(user => user.role === "admin");
    const student = users.find(user => user.role === "student");
    if (!admin || !student) throw new Error("Local smoke-test users are missing");

    async function tokenFor(user) {
        if (!user.tenantId) throw new Error("Local smoke-test user is not assigned to a tenant");
        const membership = await db.collection("memberships").findOne({
            userId: user._id,
            tenantId: user.tenantId,
            status: "active"
        });
        if (!membership) throw new Error("Local smoke-test user has no active tenant membership");
        user.tenantContext = { tenantId: user.tenantId, role: membership.role };
        return { token: generateToken(user), tenantId: String(user.tenantId) };
    }

    const adminAuth = await tokenFor(admin);
    const studentAuth = await tokenFor(student);
    const studentIdentity = [];
    if (student.referenceId) studentIdentity.push({ studentId: student.referenceId });
    if (student.email) studentIdentity.push({ email: student.email });
    const studentRecord = await db.collection("students").findOne({
        tenantId: student.tenantId,
        $or: studentIdentity
    });
    const studentIds = new Set([
        student.referenceId,
        studentRecord?.studentId,
        studentRecord?._id ? String(studentRecord._id) : null
    ].filter(Boolean).map(String));
    await request("health", "/", {}, 200);
    await request("missing bearer token", "/students", {}, 401);
    await request("authenticated live class list", "/livekit/sessions", {
        headers: { Authorization: `Bearer ${adminAuth.token}` }
    }, 200, body => body?.success === true && Array.isArray(body.sessions));
    await request("student live class list", "/livekit/sessions", {
        headers: { Authorization: `Bearer ${studentAuth.token}` }
    }, 200, body => body?.success === true && Array.isArray(body.sessions));
    await request("student cannot schedule live classes", "/livekit/sessions", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${studentAuth.token}`,
            "Content-Type": "application/json"
        },
        body: JSON.stringify({})
    }, 403);
    await request("tenant subscription entitlements", "/subscriptions/entitlements", {
        headers: { Authorization: `Bearer ${adminAuth.token}` }
    }, 200, body => body?.success === true && ["enabled", "restricted"].includes(body.access));
    await request("tenant profile media lookup", "/storage/cloudinary/profile", {
        headers: { Authorization: `Bearer ${adminAuth.token}` }
    }, 200, body => body?.success === true && (body.secureUrl === null || typeof body.secureUrl === "string"));
    await request("tenant context", "/tenant", {
        headers: { Authorization: `Bearer ${adminAuth.token}` }
    }, 200);
    await request("tenant-scoped list", "/students", {
        headers: {
            Authorization: `Bearer ${adminAuth.token}`,
            "X-Tenant-ID": adminAuth.tenantId
        }
    }, 200);
    await request("unassigned tenant denied", "/students", {
        headers: {
            Authorization: `Bearer ${adminAuth.token}`,
            "X-Tenant-ID": new ObjectId().toHexString()
        }
    }, 403);
    await request("student cannot create student", "/students", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${studentAuth.token}`,
            "Content-Type": "application/json"
        },
        body: "{}"
    }, 403);
    await request("student list is self-scoped", "/students", {
        headers: { Authorization: `Bearer ${studentAuth.token}` }
    }, 200, body => Array.isArray(body)
        && body.every(record => studentIds.has(String(record.studentId))
            || String(record.email || "").toLowerCase() === String(student.email || "").toLowerCase()));
    await request("student fees are self-scoped", "/fees", {
        headers: { Authorization: `Bearer ${studentAuth.token}` }
    }, 200, body => Array.isArray(body)
        && body.every(record => studentIds.has(String(record.studentId))
            || String(record.studentEmail || "").toLowerCase() === String(student.email || "").toLowerCase()));
    await request(`missing record is hidden`, `/students/${new ObjectId().toHexString()}`, {
        headers: { Authorization: `Bearer ${adminAuth.token}` }
    }, 404);
    await request("unknown account reset is enumeration-safe", "/auth/password/request-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: `api-smoke-${Date.now()}@invalid.test` })
    }, 200);

    console.log(JSON.stringify({
        passed: results.filter(result => result.passed).length,
        total: results.length,
        results
    }, null, 2));
    if (results.some(result => !result.passed)) process.exitCode = 1;
} finally {
    await client.close();
}
