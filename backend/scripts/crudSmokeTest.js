import "dotenv/config";
import { MongoClient, ObjectId } from "mongodb";
import { generateToken } from "../utils/auth.js";

const uri = process.env.MONGODB_URI || "";
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?(?:\/|$)/i.test(uri)) {
    throw new Error("CRUD smoke tests are limited to a local MongoDB URI");
}

const baseUrl = process.env.TEST_API_URL || "http://localhost:5000";
const apiOrigin = new URL(baseUrl).origin;
if (!["http://localhost:5000", "http://127.0.0.1:5000"].includes(apiOrigin)) {
    throw new Error("CRUD smoke tests only call the local API at localhost:5000");
}

const client = new MongoClient(uri, { serverSelectionTimeoutMS: 3000 });
const results = [];
const cleanups = [];
const timings = [];
let adminAuth;

async function request(name, method, path, expectedStatus, body, validate) {
    const startedAt = performance.now();
    const response = await fetch(`${apiOrigin}${path}`, {
        method,
        headers: {
            Authorization: `Bearer ${adminAuth.token}`,
            "X-Tenant-ID": adminAuth.tenantId,
            ...(body === undefined ? {} : { "Content-Type": "application/json" })
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
    const durationMs = performance.now() - startedAt;
    const payload = await response.json().catch(() => null);
    timings.push({ name, durationMs });
    const passed = response.status === expectedStatus && (!validate || validate(payload));
    results.push({ name, status: response.status, expectedStatus, durationMs: Math.round(durationMs), passed });
    if (!passed) {
        throw new Error(`${name}: expected HTTP ${expectedStatus}, received ${response.status}`);
    }
    return payload;
}

function remember(collection, id, tenantId) {
    if (id && ObjectId.isValid(String(id))) {
        cleanups.push({ collection, id: new ObjectId(String(id)), tenantId });
    }
}

async function crudEntity({ name, path, collection, createBody, updateBody, verifyUpdated, deferDelete = false }) {
    const created = await request(
        `${name} create`,
        "POST",
        path,
        201,
        createBody,
        body => body?.success === true && Boolean(body.insertedId)
    );
    remember(collection, created.insertedId, adminAuth.tenantObjectId);

    const id = String(created.insertedId);
    const read = await request(`${name} read`, "GET", `${path}/${id}`, 200);
    if (!read || String(read._id) !== id) throw new Error(`${name} read returned the wrong resource`);

    await request(`${name} update`, "PUT", `${path}/${id}`, 200, updateBody, body => body?.success === true);
    const updated = await request(`${name} read after update`, "GET", `${path}/${id}`, 200);
    if (!verifyUpdated(updated)) throw new Error(`${name} update was not persisted`);

    const record = { id, path, collection, created, updated };
    if (!deferDelete) await deleteEntity(record, name);
    return record;
}

async function deleteEntity(record, label) {
    await request(`${label} delete`, "DELETE", `${record.path}/${record.id}`, 200, undefined, body => body?.success === true);
    const cleanupIndex = cleanups.findIndex(item =>
        item.collection === record.collection && String(item.id) === record.id
    );
    if (cleanupIndex >= 0) cleanups.splice(cleanupIndex, 1);
    await request(`${label} read after delete`, "GET", `${record.path}/${record.id}`, 404);
}

try {
    await client.connect();
    const db = client.db(process.env.DB_NAME || "edunest");
    const admin = await db.collection("users").findOne({
        role: "admin",
        status: "Active",
        tenantId: { $exists: true }
    });
    if (!admin) throw new Error("Local smoke-test admin user is missing");
    const membership = await db.collection("memberships").findOne({
        userId: admin._id,
        tenantId: admin.tenantId,
        status: "active"
    });
    if (!membership || String(membership.role).toLowerCase() !== "admin") {
        throw new Error("Local smoke-test admin needs an active admin membership");
    }
    admin.tenantContext = { tenantId: admin.tenantId, role: membership.role };
    adminAuth = {
        token: generateToken(admin),
        tenantId: String(admin.tenantId),
        tenantObjectId: admin.tenantId
    };

    const marker = `EduNest CRUD smoke ${Date.now()}`;
    const course = await crudEntity({
        name: "Course",
        path: "/courses",
        collection: "courses",
        createBody: { courseName: `${marker} course`, duration: "1 week", fee: 100, status: "Active" },
        updateBody: { courseName: `${marker} course updated` },
        verifyUpdated: value => value.courseName === `${marker} course updated`,
        deferDelete: true
    });

    const courseRecord = await db.collection("courses").findOne({
        _id: new ObjectId(course.id),
        tenantId: admin.tenantId
    });
    if (!courseRecord) throw new Error("Created test course is missing from its tenant database");

    const teacher = await crudEntity({
        name: "Teacher",
        path: "/teachers",
        collection: "teachers",
        createBody: {
            firstName: marker,
            lastName: "Teacher",
            email: `crud-${Date.now()}@invalid.test`,
            mobile: "0000000000",
            status: "Active"
        },
        updateBody: { subject: "Smoke-test subject" },
        verifyUpdated: value => value.subject === "Smoke-test subject",
        deferDelete: true
    });

    const teacherRecord = await db.collection("teachers").findOne({
        _id: new ObjectId(teacher.id),
        tenantId: admin.tenantId
    });
    if (!teacherRecord) throw new Error("Created test teacher is missing from its tenant database");

    const batch = await crudEntity({
        name: "Batch",
        path: "/batches",
        collection: "batches",
        createBody: {
            batchName: `${marker} batch`,
            courseId: courseRecord.courseCode || courseRecord.courseId || course.id,
            teacherId: teacherRecord.teacherId || teacher.id,
            status: "Active"
        },
        updateBody: { timing: "18:00-19:00" },
        verifyUpdated: value => value.timing === "18:00-19:00",
        deferDelete: true
    });

    const batchRecord = await db.collection("batches").findOne({
        _id: new ObjectId(batch.id),
        tenantId: admin.tenantId
    });
    if (!batchRecord) throw new Error("Created test batch is missing from its tenant database");

    const student = await crudEntity({
        name: "Student",
        path: "/students",
        collection: "students",
        createBody: {
            firstName: marker,
            lastName: "Student",
            email: `crud-student-${Date.now()}@invalid.test`,
            mobile: "0000000000",
            courseId: String(courseRecord.courseCode || courseRecord.courseId || course.id),
            batchId: String(batchRecord.batchCode || batchRecord.batchId || batch.id),
            status: "Active"
        },
        updateBody: { address: "Smoke-test address" },
        verifyUpdated: value => value.address === "Smoke-test address",
        deferDelete: true
    });

    const studentRecord = await db.collection("students").findOne({
        _id: new ObjectId(student.id),
        tenantId: admin.tenantId
    });
    if (!studentRecord) throw new Error("Created test student is missing from its tenant database");
    const studentId = String(studentRecord.studentId || student.id);

    await crudEntity({
        name: "Attendance",
        path: "/attendance",
        collection: "attendance",
        createBody: {
            studentId,
            studentName: `${marker} Student`,
            batchId: studentRecord.batchId,
            batchName: batchRecord.batchName,
            attendanceDate: `2099-01-01-crud-${Date.now()}`,
            status: "Present",
            remarks: marker
        },
        updateBody: { remarks: `${marker} updated` },
        verifyUpdated: value => value.remarks === `${marker} updated`
    });

    await crudEntity({
        name: "Fee",
        path: "/fees",
        collection: "fees",
        createBody: {
            studentId,
            studentName: `${marker} Student`,
            course: courseRecord.courseName,
            batch: batchRecord.batchName,
            totalFee: 100,
            paidFee: 25,
            paymentDate: "2099-01-01"
        },
        updateBody: { totalFee: 150, paidFee: 50 },
        verifyUpdated: value => Number(value.totalFee) === 150
            && Number(value.paidFee) === 50
            && Number(value.dueFee) === 100
    });

    const material = await request(
        "Material create",
        "POST",
        "/materials",
        201,
        {
            title: `${marker} material`,
            materialType: "Document",
            uploadedBy: marker,
            courseId: String(courseRecord.courseCode || courseRecord.courseId || course.id),
            batchId: String(batchRecord.batchCode || batchRecord.batchId || batch.id),
            status: "Active"
        },
        body => body?.success === true && Boolean(body.insertedId)
    );
    remember("materials", material.insertedId, adminAuth.tenantObjectId);
    const materialId = String(material.insertedId);
    await request("Material read", "GET", `/materials/${materialId}`, 200);
    await request("Material delete", "DELETE", `/materials/${materialId}`, 200, undefined, body => body?.success === true);
    cleanups.splice(cleanups.findIndex(item => item.collection === "materials" && String(item.id) === materialId), 1);
    await request("Material read after delete", "GET", `/materials/${materialId}`, 404);

    await deleteEntity(student, "Student");
    await deleteEntity(batch, "Batch");
    await deleteEntity(teacher, "Teacher");
    await deleteEntity(course, "Course");
} finally {
    for (const item of cleanups.reverse()) {
        await client.db(process.env.DB_NAME || "edunest")
            .collection(item.collection)
            .deleteOne({ _id: item.id, tenantId: item.tenantId });
    }
    await client.close();
}

const ordered = timings.map(item => item.durationMs).sort((a, b) => a - b);
const percentile = value => ordered.length
    ? Math.round(ordered[Math.min(ordered.length - 1, Math.ceil(ordered.length * value) - 1)])
    : null;
console.log(JSON.stringify({
    passed: results.filter(result => result.passed).length,
    total: results.length,
    apiLatencyMs: { p50: percentile(0.5), p95: percentile(0.95), samples: ordered.length },
    results
}, null, 2));
