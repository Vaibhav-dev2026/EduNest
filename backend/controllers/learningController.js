import { ObjectId } from "mongodb";
import { getDB } from "../config/database.js";
import { effectiveRole, isTenantAdmin } from "../utils/learningAccess.js";
import { checkCreateEntitlement } from "../utils/entitlements.js";

const RESOURCES = {
    schedules: {
        collection: "classSchedules",
        fields: ["title", "description", "courseId", "batchId", "teacherId", "startAt", "endAt", "timeZone", "status", "isOnline", "settings"]
    },
    "live-sessions": {
        collection: "liveSessions",
        fields: ["scheduleId", "title", "description", "courseId", "batchId", "teacherId", "startAt", "endAt", "timeZone", "status", "isOnline", "settings"]
    },
    calendar: {
        collection: "academicCalendar",
        fields: ["title", "description", "type", "startAt", "endAt", "timeZone", "courseId", "batchId", "status"]
    },
    timetable: {
        collection: "timetable",
        fields: ["title", "courseId", "batchId", "teacherId", "dayOfWeek", "startTime", "endTime", "timeZone", "status"]
    },
    assignments: {
        collection: "assignments",
        fields: ["title", "description", "courseId", "batchId", "teacherId", "dueAt", "attachments", "status", "publishedAt"]
    },
    submissions: {
        collection: "assignmentSubmissions",
        fields: ["assignmentId", "content", "attachments", "submittedAt"]
    },
    assessments: {
        collection: "assessments",
        fields: ["title", "description", "courseId", "batchId", "teacherId", "startsAt", "endsAt", "totalMarks", "gradingConfig", "status"]
    },
    results: {
        collection: "results",
        fields: ["assessmentId", "studentId", "marks", "grade", "feedback", "published"]
    },
    admissions: {
        collection: "admissions",
        fields: ["fullName", "email", "phone", "courseId", "status", "notes", "followUpAt"]
    },
    enquiries: {
        collection: "enquiries",
        fields: ["fullName", "email", "phone", "courseId", "status", "notes", "followUpAt"]
    },
    guardians: {
        collection: "guardians",
        fields: ["fullName", "email", "phone", "studentId", "relationship", "status"]
    },
    progress: {
        collection: "progressReports",
        fields: ["studentId", "courseId", "batchId", "period", "summary", "metrics", "published"]
    }
};

const STAFF_ONLY = new Set(["admissions", "enquiries", "guardians"]);
const PUBLISHED_STATUSES = ["published", "scheduled", "active"];

function respond(res, status, body) {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
}

async function readJson(req) {
    return new Promise((resolve, reject) => {
        let body = "";
        req.on("data", chunk => {
            body += chunk;
            if (body.length > 2_000_000) reject(new Error("Request body is too large"));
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

function cleanPayload(data, fields) {
    const result = {};
    for (const field of fields) {
        if (Object.prototype.hasOwnProperty.call(data, field)) result[field] = data[field];
    }
    return result;
}

function identityValues(user, record) {
    return [...new Set([
        user.referenceId,
        record?.studentId,
        record?._id ? String(record._id) : null
    ].filter(Boolean).map(String))];
}

async function getStudentRecord(db, user) {
    const clauses = [];
    if (user.referenceId) clauses.push({ studentId: String(user.referenceId) });
    if (user.email) clauses.push({ email: String(user.email).toLowerCase() });
    return clauses.length
        ? db.collection("students").findOne({ $or: clauses })
        : null;
}

async function getTeacherRecord(db, user) {
    const clauses = [];
    if (user.referenceId) clauses.push({ teacherId: String(user.referenceId) });
    if (user.email) clauses.push({ email: String(user.email).toLowerCase() });
    return clauses.length
        ? db.collection("teachers").findOne({ $or: clauses })
        : null;
}

function ownRecordFilter(resource, user, ids) {
    const identity = ids.length ? ids : ["__no_associated_record__"];
    if (resource === "submissions" || resource === "results" || resource === "progress") {
        return { studentId: { $in: identity } };
    }
    if (resource === "guardians") return { _id: null };
    const audience = [{ createdBy: String(user._id) }];
    if (user.referenceId) audience.push({ teacherId: String(user.referenceId) });
    return { $or: audience };
}

async function buildReadFilter(db, user, resource) {
    const role = effectiveRole(user);
    if (["platform_super_admin", "institute_owner", "admin"].includes(role)) return {};

    if (role === "student") {
        const student = await getStudentRecord(db, user);
        const ids = identityValues(user, student);
        if (resource === "calendar") {
            return { status: { $in: PUBLISHED_STATUSES } };
        }
        if (resource === "submissions" || resource === "results" || resource === "progress") {
            return ownRecordFilter(resource, user, ids);
        }
        if (STAFF_ONLY.has(resource) || !student) return { _id: null };
        const audience = [];
        if (student.batchId) audience.push({ batchId: String(student.batchId) });
        if (student.courseId) audience.push({ courseId: String(student.courseId) });
        if (resource === "schedules" || resource === "live-sessions" || resource === "timetable") {
            if (audience.length) return { $and: [{ $or: audience }, { status: { $in: PUBLISHED_STATUSES } }] };
            return { _id: null };
        }
        if (resource === "assignments" || resource === "assessments") {
            if (audience.length) return { $and: [{ $or: audience }, { status: "published" }] };
            return { _id: null };
        }
        return { $and: [{ $or: audience.length ? audience : [{ _id: null }] }, { status: { $in: PUBLISHED_STATUSES } }] };
    }

    if (role === "teacher") {
        const teacher = await getTeacherRecord(db, user);
        if (!teacher) return { _id: null };
        const ids = identityValues(user, teacher);
        if (resource === "submissions") {
            return teacher.batchId
                ? { batchId: String(teacher.batchId) }
                : { _id: null };
        }
        return ownRecordFilter(resource, user, ids);
    }

    return { _id: null };
}

function validDate(value) {
    return value === undefined || value === null || value === ""
        || (typeof value === "string" && Number.isFinite(Date.parse(value)));
}

function hasValidScheduleRange(data) {
    if (!validDate(data.startAt) || !validDate(data.endAt)) return false;
    if (data.startAt && data.endAt) return Date.parse(data.endAt) > Date.parse(data.startAt);
    return true;
}

export async function listLearningResource(req, res, resource, id = null, user) {
    const config = RESOURCES[resource];
    if (!config) return respond(res, 404, { success: false, message: "Learning resource not found" });
    if (id && !ObjectId.isValid(id)) return respond(res, 404, { success: false, message: "Learning resource not found" });
    try {
        const db = getDB();
        const accessFilter = await buildReadFilter(db, user, resource);
        const filter = id
            ? { $and: [accessFilter, { _id: new ObjectId(id) }] }
            : accessFilter;
        if (id) {
            const item = await db.collection(config.collection).findOne(filter);
            return item
                ? respond(res, 200, { success: true, item })
                : respond(res, 404, { success: false, message: "Learning resource not found" });
        }
        const items = await db.collection(config.collection)
            .find(filter)
            .sort({ createdAt: -1 })
            .limit(200)
            .toArray();
        return respond(res, 200, { success: true, items });
    } catch (error) {
        return respond(res, 500, { success: false, message: error.message });
    }
}

export async function createLearningResource(req, res, resource, user) {
    const config = RESOURCES[resource];
    if (!config) return respond(res, 404, { success: false, message: "Learning resource not found" });
    try {
        const data = await readJson(req);
        const clean = cleanPayload(data, config.fields);
        if (resource === "live-sessions" || (resource === "schedules" && clean.isOnline === true)) {
            const entitlement = await checkCreateEntitlement(user, "liveClasses");
            if (!entitlement.allowed) return respond(res, 403, { success: false, message: entitlement.message });
        }
        if (resource === "submissions") {
            if (!ObjectId.isValid(clean.assignmentId)) {
                return respond(res, 400, { success: false, message: "Valid assignmentId is required" });
            }
            const db = getDB();
            const student = await getStudentRecord(db, user);
            if (!student) return respond(res, 403, { success: false, message: "Student record is unavailable" });
            const assignment = await db.collection("assignments").findOne({
                _id: new ObjectId(clean.assignmentId),
                status: "published"
            });
            if (!assignment) return respond(res, 404, { success: false, message: "Assignment not found" });
            const studentIds = identityValues(user, student);
            if ((assignment.batchId && String(student.batchId) !== String(assignment.batchId))
                || (assignment.courseId && String(student.courseId) !== String(assignment.courseId))) {
                return respond(res, 403, { success: false, message: "Assignment is not available to this student" });
            }
            if (assignment.dueAt && Date.parse(assignment.dueAt) < Date.now()) {
                return respond(res, 409, { success: false, message: "Assignment submission deadline has passed" });
            }
            const studentId = student.studentId || user.referenceId || String(student._id);
            const result = await db.collection(config.collection).updateOne(
                { assignmentId: new ObjectId(clean.assignmentId), studentId },
                {
                    $set: { ...clean, assignmentId: new ObjectId(clean.assignmentId), studentId, submittedAt: new Date(), updatedAt: new Date() },
                    $setOnInsert: { tenantId: user.tenantContext.tenantId, createdBy: String(user._id), createdAt: new Date() }
                },
                { upsert: true }
            );
            return respond(res, result.upsertedCount ? 201 : 200, {
                success: true,
                id: result.upsertedId || null,
                studentId,
                identityCount: studentIds.length
            });
        }

        if (!clean.title && !["results", "progress"].includes(resource)) {
            return respond(res, 400, { success: false, message: "A title is required" });
        }
        if (!hasValidScheduleRange(clean)) {
            return respond(res, 400, { success: false, message: "A valid start/end date range is required" });
        }
        const role = effectiveRole(user);
        if (["schedules", "live-sessions", "assignments", "assessments"].includes(resource)
            && role === "teacher") {
            const teacher = await getTeacherRecord(getDB(), user);
            if (!teacher) return respond(res, 403, { success: false, message: "Teacher record is unavailable" });
            clean.teacherId = teacher.teacherId || user.referenceId || String(teacher._id);
        }
        if (resource === "results" && role === "teacher" && !clean.studentId) {
            return respond(res, 400, { success: false, message: "A studentId is required" });
        }
        clean.status = clean.status || (resource === "assignments" ? "draft" : "scheduled");
        const db = getDB();
        const result = await db.collection(config.collection).insertOne({
            ...clean,
            createdBy: String(user._id),
            createdAt: new Date(),
            updatedAt: new Date()
        });
        return respond(res, 201, { success: true, id: result.insertedId });
    } catch (error) {
        return respond(res, 500, { success: false, message: error.message });
    }
}

export async function updateLearningResource(req, res, resource, id, user) {
    const config = RESOURCES[resource];
    if (!config || !ObjectId.isValid(id)) return respond(res, 404, { success: false, message: "Learning resource not found" });
    try {
        const data = await readJson(req);
        const clean = cleanPayload(data, config.fields);
        if (!hasValidScheduleRange(clean)) {
            return respond(res, 400, { success: false, message: "A valid start/end date range is required" });
        }
        const db = getDB();
        const current = await db.collection(config.collection).findOne({ _id: new ObjectId(id) });
        if (!current) return respond(res, 404, { success: false, message: "Learning resource not found" });
        if (!isTenantAdmin(user) && String(current.createdBy) !== String(user._id)) {
            return respond(res, 404, { success: false, message: "Learning resource not found" });
        }
        if (resource === "submissions" || resource === "results") {
            return respond(res, 403, { success: false, message: "This resource cannot be edited through this endpoint" });
        }
        const result = await db.collection(config.collection).updateOne(
            { _id: new ObjectId(id), createdBy: current.createdBy },
            { $set: { ...clean, updatedAt: new Date() } }
        );
        return respond(res, result.matchedCount ? 200 : 404, { success: Boolean(result.matchedCount) });
    } catch (error) {
        return respond(res, 500, { success: false, message: error.message });
    }
}

export async function deleteLearningResource(req, res, resource, id, user) {
    const config = RESOURCES[resource];
    if (!config || !ObjectId.isValid(id)) return respond(res, 404, { success: false, message: "Learning resource not found" });
    const db = getDB();
    const current = await db.collection(config.collection).findOne({ _id: new ObjectId(id) });
    if (!current || (!isTenantAdmin(user) && String(current.createdBy) !== String(user._id))) {
        return respond(res, 404, { success: false, message: "Learning resource not found" });
    }
    const result = await db.collection(config.collection).deleteOne({
        _id: new ObjectId(id),
        createdBy: current.createdBy
    });
    return respond(res, result.deletedCount ? 200 : 404, { success: Boolean(result.deletedCount) });
}
