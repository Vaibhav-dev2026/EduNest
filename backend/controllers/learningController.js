import { ObjectId } from "mongodb";
import { getDB } from "../config/database.js";

const COLLECTIONS = new Set([
    "classSchedules",
    "liveSessions",
    "academicCalendar",
    "timetable",
    "assignments",
    "assignmentSubmissions",
    "assessments",
    "results",
    "admissions",
    "enquiries",
    "guardians",
    "progressReports"
]);

function readJson(req) {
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

function collectionName(resource) {
    const map = {
        schedules: "classSchedules",
        "live-sessions": "liveSessions",
        calendar: "academicCalendar",
        timetable: "timetable",
        assignments: "assignments",
        submissions: "assignmentSubmissions",
        assessments: "assessments",
        results: "results",
        admissions: "admissions",
        enquiries: "enquiries",
        guardians: "guardians",
        progress: "progressReports"
    };
    return map[resource] || null;
}

export async function listLearningResource(req, res, resource) {
    const name = collectionName(resource);
    if (!name || !COLLECTIONS.has(name)) return notFound(res);
    const db = getDB();
    const items = await db.collection(name).find({}).sort({ createdAt: -1 }).limit(200).toArray();
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: true, items }));
}

export async function createLearningResource(req, res, resource, user) {
    const name = collectionName(resource);
    if (!name || !COLLECTIONS.has(name)) return notFound(res);
    try {
        const data = await readJson(req);
        delete data._id;
        delete data.tenantId;
        const db = getDB();
        const result = await db.collection(name).insertOne({
            ...data,
            createdBy: String(user._id),
            createdAt: new Date(),
            updatedAt: new Date()
        });
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: true, id: result.insertedId }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function updateLearningResource(req, res, resource, id) {
    const name = collectionName(resource);
    if (!name || !ObjectId.isValid(id)) return notFound(res);
    try {
        const data = await readJson(req);
        delete data._id;
        delete data.tenantId;
        const db = getDB();
        const result = await db.collection(name).updateOne(
            { _id: new ObjectId(id) },
            { $set: { ...data, updatedAt: new Date() } }
        );
        res.writeHead(result.matchedCount ? 200 : 404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: Boolean(result.matchedCount) }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function deleteLearningResource(req, res, resource, id) {
    const name = collectionName(resource);
    if (!name || !ObjectId.isValid(id)) return notFound(res);
    const db = getDB();
    const result = await db.collection(name).deleteOne({ _id: new ObjectId(id) });
    res.writeHead(result.deletedCount ? 200 : 404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: Boolean(result.deletedCount) }));
}

function notFound(res) {
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: false, message: "Learning resource not found" }));
}
