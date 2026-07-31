import { ObjectId } from "mongodb";
import { getDB } from "../config/database.js";

export async function home(req, res) {

    res.writeHead(200, {
        "Content-Type": "application/json"
    });

    res.end(JSON.stringify({
        success: true,
        message: "EduNest Backend Running Successfully"
    }));

}

export async function getStudents(req, res) {

    try {

        const db = getDB();

        const students = await db
            .collection("students")
            .find({})
            .toArray();

        res.writeHead(200, {
            "Content-Type": "application/json"
        });

        res.end(JSON.stringify(students));

    }

    catch (error) {

        res.writeHead(500, {
            "Content-Type": "application/json"
        });

        res.end(JSON.stringify({
            success: false,
            message: error.message
        }));

    }

}

export async function getStudentById(req, res, id) {

    try {

        const db = getDB();

        const student = await db
            .collection("students")
            .findOne({
                _id: new ObjectId(id)
            });

        if (!student) {

            res.writeHead(404, {
                "Content-Type": "application/json"
            });

            return res.end(JSON.stringify({
                success: false,
                message: "Student Not Found"
            }));

        }

        res.writeHead(200, {
            "Content-Type": "application/json"
        });

        res.end(JSON.stringify(student));

    }

    catch (error) {

        res.writeHead(500, {
            "Content-Type": "application/json"
        });

        res.end(JSON.stringify({
            success: false,
            message: error.message
        }));

    }

}

export async function addStudent(req, res) {

    let body = "";

    req.on("data", chunk => {

        body += chunk;

    });

    req.on("end", async () => {

        try {

            const db = getDB();

            const student = JSON.parse(body);

            // ── Auto-generate a unique studentId server-side ──────────────────
            // Fetch all existing studentIds that follow the EDU### pattern,
            // find the highest numeric suffix, then increment by 1.
            const existing = await db
                .collection("students")
                .find({ studentId: { $regex: /^EDU\d+$/i } }, { projection: { studentId: 1, _id: 0 } })
                .toArray();

            let nextNum = 1;

            if (existing.length > 0) {
                const nums = existing
                    .map(s => parseInt(s.studentId.replace(/^EDU/i, ""), 10))
                    .filter(n => !isNaN(n));

                if (nums.length > 0) {
                    nextNum = Math.max(...nums) + 1;
                }
            }

            const generatedId = "EDU" + String(nextNum).padStart(3, "0");
            student.studentId = generatedId;
            // ─────────────────────────────────────────────────────────────────

            const result = await db
                .collection("students")
                .insertOne(student);

            res.writeHead(201, {
                "Content-Type": "application/json"
            });

            res.end(JSON.stringify({
                success: true,
                message: "Student Added Successfully",
                insertedId: result.insertedId,
                studentId: generatedId
            }));

        }

        catch (error) {

            // E11000: MongoDB duplicate key error
            if (error.code === 11000) {

                res.writeHead(409, {
                    "Content-Type": "application/json"
                });

                return res.end(JSON.stringify({
                    success: false,
                    message: "A student with this ID already exists. Please try again."
                }));

            }

            res.writeHead(500, {
                "Content-Type": "application/json"
            });

            res.end(JSON.stringify({
                success: false,
                message: error.message
            }));

        }

    });

}

export async function updateStudent(req, res, id) {

    let body = "";

    req.on("data", chunk => {

        body += chunk;

    });

    req.on("end", async () => {

        try {

            const db = getDB();

            const student = JSON.parse(body);
            delete student._id;

            await db
                .collection("students")
                .updateOne(

                    {
                        _id: new ObjectId(id)
                    },

                    {
                        $set: student
                    }

                );

            res.writeHead(200, {
                "Content-Type": "application/json"
            });

            res.end(JSON.stringify({
                success: true,
                message: "Student Updated Successfully"
            }));

        }

        catch (error) {

            res.writeHead(500, {
                "Content-Type": "application/json"
            });

            res.end(JSON.stringify({
                success: false,
                message: error.message
            }));

        }

    });

}

export async function deleteStudent(req, res, id) {

    try {

        const db = getDB();

        await db
            .collection("students")
            .deleteOne({

                _id: new ObjectId(id)

            });

        res.writeHead(200, {
            "Content-Type": "application/json"
        });

        res.end(JSON.stringify({
            success: true,
            message: "Student Deleted Successfully"
        }));

    }

    catch (error) {

        res.writeHead(500, {
            "Content-Type": "application/json"
        });

        res.end(JSON.stringify({
            success: false,
            message: error.message
        }));

    }

}

// =======================
// TEACHER MODULE
// =======================

export async function getTeachers(req, res) {
    try {
        const db = getDB();
        const teachers = await db.collection("teachers").find({}).toArray();
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(teachers));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function getTeacherById(req, res, id) {
    try {
        const db = getDB();
        const teacher = await db.collection("teachers").findOne({ _id: new ObjectId(id) });
        if (!teacher) {
            res.writeHead(404, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Teacher Not Found" }));
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(teacher));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

// GET /teachers/profile?referenceId=TCH001&email=teacher@example.com
// Returns the teacher document for the currently logged-in teacher.
// Matching priority: teacherId (referenceId) → email (case-insensitive fallback)
export async function getTeacherProfile(req, res) {
    try {
        const db = getDB();

        // Parse query string from the URL
        const urlObj = new URL(req.url, "http://localhost");
        const referenceId = (urlObj.searchParams.get("referenceId") || "").trim();
        const email = (urlObj.searchParams.get("email") || "").trim().toLowerCase();

        if (!referenceId && !email) {
            res.writeHead(400, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "referenceId or email is required" }));
        }

        let teacher = null;

        // 1️⃣ Try matching by teacherId (case-insensitive)
        if (referenceId) {
            teacher = await db.collection("teachers").findOne({
                teacherId: { $regex: new RegExp(`^${referenceId}$`, "i") }
            });
        }

        // 2️⃣ Fallback: match by email (case-insensitive)
        if (!teacher && email) {
            teacher = await db.collection("teachers").findOne({
                email: { $regex: new RegExp(`^${email}$`, "i") }
            });
        }

        // 3️⃣ Last resort: match by firstName+lastName from email prefix (handles mismatched IDs)
        if (!teacher && email) {
            const allTeachers = await db.collection("teachers").find({}).toArray();
            teacher = allTeachers.find(t =>
                (t.email || "").toLowerCase() === email
            ) || null;
        }

        if (!teacher) {
            res.writeHead(404, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({
                success: false,
                message: "No teacher profile found. Please ask the Admin to create your profile."
            }));
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(teacher));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}



export async function addTeacher(req, res) {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", async () => {
        try {
            const db = getDB();
            const teacher = JSON.parse(body);

            // ── Auto-generate a unique teacherId server-side ─────────────
            const existing = await db
                .collection("teachers")
                .find({ teacherId: { $regex: /^TCH\d+$/i } }, { projection: { teacherId: 1, _id: 0 } })
                .toArray();

            let nextNum = 1;
            if (existing.length > 0) {
                const nums = existing
                    .map(t => parseInt(t.teacherId.replace(/^TCH/i, ""), 10))
                    .filter(n => !isNaN(n));
                if (nums.length > 0) {
                    nextNum = Math.max(...nums) + 1;
                }
            }

            const generatedId = "TCH" + String(nextNum).padStart(3, "0");
            teacher.teacherId = generatedId;
            // ─────────────────────────────────────────────────────────────

            const result = await db.collection("teachers").insertOne(teacher);
            res.writeHead(201, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: true, message: "Teacher Added Successfully", insertedId: result.insertedId, teacherId: generatedId }));
        } catch (error) {
            // E11000: MongoDB duplicate key error
            if (error.code === 11000) {
                res.writeHead(409, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({ success: false, message: "A teacher with this ID already exists. Please try again." }));
            }
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, message: error.message }));
        }
    });
}

export async function updateTeacher(req, res, id) {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", async () => {
        try {
            const db = getDB();
            const teacher = JSON.parse(body);
            delete teacher._id;
            await db.collection("teachers").updateOne(
                { _id: new ObjectId(id) },
                { $set: teacher }
            );
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: true, message: "Teacher Updated Successfully" }));
        } catch (error) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, message: error.message }));
        }
    });
}

export async function deleteTeacher(req, res, id) {
    try {
        const db = getDB();
        await db.collection("teachers").deleteOne({ _id: new ObjectId(id) });
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: true, message: "Teacher Deleted Successfully" }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

// =======================
// COURSE MODULE
// =======================

export async function getCourses(req, res) {
    try {
        const db = getDB();
        const courses = await db.collection("courses").find({}).toArray();
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(courses));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function getCourseById(req, res, id) {
    try {
        const db = getDB();
        const course = await db.collection("courses").findOne({ _id: new ObjectId(id) });
        if (!course) {
            res.writeHead(404, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Course Not Found" }));
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(course));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function addCourse(req, res) {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", async () => {
        try {
            const db = getDB();
            const course = JSON.parse(body);

            // ── Auto-generate a unique courseCode server-side ─────────────
            const existing = await db
                .collection("courses")
                .find({ $or: [{ courseCode: { $regex: /^CRS\d+$/i } }, { courseId: { $regex: /^CRS\d+$/i } }] }, { projection: { courseCode: 1, courseId: 1, _id: 0 } })
                .toArray();

            let nextNum = 1;
            if (existing.length > 0) {
                const nums = existing
                    .map(c => {
                        const code = c.courseCode || c.courseId || "";
                        return parseInt(code.replace(/^CRS/i, ""), 10);
                    })
                    .filter(n => !isNaN(n));
                if (nums.length > 0) {
                    nextNum = Math.max(...nums) + 1;
                }
            }

            const generatedId = "CRS" + String(nextNum).padStart(3, "0");
            course.courseCode = generatedId;
            course.courseId = generatedId;
            // ─────────────────────────────────────────────────────────────

            const result = await db.collection("courses").insertOne(course);
            res.writeHead(201, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: true, message: "Course Added Successfully", insertedId: result.insertedId, courseCode: generatedId }));
        } catch (error) {
            // E11000: MongoDB duplicate key error
            if (error.code === 11000) {
                res.writeHead(409, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({ success: false, message: "A course with this code already exists. Please try again." }));
            }
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, message: error.message }));
        }
    });
}

export async function updateCourse(req, res, id) {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", async () => {
        try {
            const db = getDB();
            const course = JSON.parse(body);
            delete course._id;
            await db.collection("courses").updateOne(
                { _id: new ObjectId(id) },
                { $set: course }
            );
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: true, message: "Course Updated Successfully" }));
        } catch (error) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, message: error.message }));
        }
    });
}

export async function deleteCourse(req, res, id) {
    try {
        const db = getDB();
        await db.collection("courses").deleteOne({ _id: new ObjectId(id) });
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: true, message: "Course Deleted Successfully" }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

// =======================
// BATCH MODULE
// =======================

export async function getBatches(req, res) {
    try {
        const db = getDB();
        const batches = await db.collection("batches").find({}).toArray();
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(batches));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function getBatchById(req, res, id) {
    try {
        const db = getDB();
        const batch = await db.collection("batches").findOne({ _id: new ObjectId(id) });
        if (!batch) {
            res.writeHead(404, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Batch Not Found" }));
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(batch));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function addBatch(req, res) {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", async () => {
        try {
            const db = getDB();
            const batch = JSON.parse(body);
            const result = await db.collection("batches").insertOne(batch);
            res.writeHead(201, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: true, message: "Batch Added Successfully", insertedId: result.insertedId }));
        } catch (error) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, message: error.message }));
        }
    });
}

export async function updateBatch(req, res, id) {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", async () => {
        try {
            const db = getDB();
            const batch = JSON.parse(body);
            delete batch._id;
            await db.collection("batches").updateOne(
                { _id: new ObjectId(id) },
                { $set: batch }
            );
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: true, message: "Batch Updated Successfully" }));
        } catch (error) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, message: error.message }));
        }
    });
}

export async function deleteBatch(req, res, id) {
    try {
        const db = getDB();
        await db.collection("batches").deleteOne({ _id: new ObjectId(id) });
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: true, message: "Batch Deleted Successfully" }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

// =======================
// ATTENDANCE MODULE
// =======================

export async function getAttendance(req, res) {
    try {
        const db = getDB();
        const records = await db.collection("attendance").find({}).sort({ createdAt: -1 }).toArray();

        // For records missing studentName/batchName, map from collections
        const needsMapping = records.some(r => !r.studentName || !r.batchName);
        if (needsMapping) {
            const [students, batches, teachers] = await Promise.all([
                db.collection("students").find({}, { projection: { studentId: 1, firstName: 1, lastName: 1 } }).toArray(),
                db.collection("batches").find({}, { projection: { batchCode: 1, batchName: 1, _id: 1 } }).toArray(),
                db.collection("teachers").find({}, { projection: { teacherId: 1, firstName: 1, lastName: 1 } }).toArray()
            ]);

            const studentMap = {};
            students.forEach(s => { if (s.studentId) studentMap[s.studentId] = `${s.firstName || ""} ${s.lastName || ""}`.trim(); });

            const batchMap = {};
            batches.forEach(b => {
                if (b.batchCode) batchMap[b.batchCode] = b.batchName;
                batchMap[String(b._id)] = b.batchName;
            });

            const teacherMap = {};
            teachers.forEach(t => { if (t.teacherId) teacherMap[t.teacherId] = `${t.firstName || ""} ${t.lastName || ""}`.trim(); });

            records.forEach(r => {
                if (!r.studentName && r.studentId) r.studentName = studentMap[r.studentId] || r.student || r.studentId;
                if (!r.batchName && r.batchId) r.batchName = batchMap[r.batchId] || r.batch || r.batchId;
                if (!r.teacherName && r.teacherId) r.teacherName = teacherMap[r.teacherId] || r.teacherId;
                // Fallback: if old records used 'student'/'batch' fields
                if (!r.studentName) r.studentName = r.student || "—";
                if (!r.batchName) r.batchName = r.batch || "—";
            });
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(records));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function getAttendanceById(req, res, id) {
    try {
        const db = getDB();
        const record = await db.collection("attendance").findOne({ _id: new ObjectId(id) });
        if (!record) {
            res.writeHead(404, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Record Not Found" }));
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(record));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function addAttendance(req, res) {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", async () => {
        try {
            const db = getDB();
            const record = JSON.parse(body);

            // ── Validate required fields ────────────────────────────────────
            if (!record.studentId || !record.attendanceDate || !record.status) {
                res.writeHead(400, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({
                    success: false,
                    message: "Missing required fields: studentId, attendanceDate, and status are required."
                }));
            }

            // ── Prevent duplicate attendance for same student on same date ──
            const duplicate = await db.collection("attendance").findOne({
                studentId: record.studentId,
                attendanceDate: record.attendanceDate
            });
            if (duplicate) {
                res.writeHead(409, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({
                    success: false,
                    message: `Attendance already marked for student ${record.studentId} on ${record.attendanceDate}. Please edit the existing record instead.`
                }));
            }

            // ── Auto-generate next attendanceId (ATT001, ATT002, ...) ───────
            const lastRecord = await db.collection("attendance")
                .find({ attendanceId: { $regex: /^ATT\d+$/i } }, { projection: { attendanceId: 1, _id: 0 } })
                .toArray();

            let nextNum = 1;
            if (lastRecord.length > 0) {
                const nums = lastRecord
                    .map(r => parseInt(r.attendanceId.replace(/^ATT/i, ""), 10))
                    .filter(n => !isNaN(n));
                if (nums.length > 0) nextNum = Math.max(...nums) + 1;
            }
            const attendanceId = "ATT" + String(nextNum).padStart(3, "0");
            // ─────────────────────────────────────────────────────────────────

            const now = new Date().toISOString();
            const newRecord = {
                attendanceId,
                studentId: record.studentId || "",
                studentName: record.studentName || record.student || "",
                batchId: record.batchId || "",
                batchName: record.batchName || record.batch || "",
                teacherId: record.teacherId || "",
                teacherName: record.teacherName || "",
                attendanceDate: record.attendanceDate,
                status: record.status,
                remarks: record.remarks || "",
                createdAt: now,
                updatedAt: now
            };

            const result = await db.collection("attendance").insertOne(newRecord);
            res.writeHead(201, { "Content-Type": "application/json" });
            res.end(JSON.stringify({
                success: true,
                message: "Attendance Marked Successfully",
                attendanceId,
                insertedId: result.insertedId
            }));
        } catch (error) {
            // Handle E11000 duplicate key as last resort
            if (error.code === 11000) {
                res.writeHead(409, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({
                    success: false,
                    message: "Duplicate attendance record. Please try again."
                }));
            }
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, message: error.message }));
        }
    });
}

export async function updateAttendance(req, res, id) {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", async () => {
        try {
            const db = getDB();
            const record = JSON.parse(body);
            delete record._id;
            delete record.attendanceId; // Never update the unique attendanceId
            record.updatedAt = new Date().toISOString();
            await db.collection("attendance").updateOne(
                { _id: new ObjectId(id) },
                { $set: record }
            );
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: true, message: "Attendance Updated Successfully" }));
        } catch (error) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, message: error.message }));
        }
    });
}

export async function deleteAttendance(req, res, id) {
    try {
        const db = getDB();
        await db.collection("attendance").deleteOne({ _id: new ObjectId(id) });
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: true, message: "Attendance Record Deleted" }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}


// =======================
// FEES MODULE
// =======================

export async function getFees(req, res) {
    try {
        const db = getDB();
        const fees = await db.collection("fees").find({}).toArray();
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(fees));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function getFeeById(req, res, id) {
    try {
        const db = getDB();
        const fee = await db.collection("fees").findOne({ _id: new ObjectId(id) });
        if (!fee) {
            res.writeHead(404, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Fee Record Not Found" }));
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(fee));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function addFee(req, res) {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", async () => {
        try {
            const db = getDB();
            const fee = JSON.parse(body);

            // ── Auto-generate Receipt Number server-side ────────────────
            const existing = await db
                .collection("fees")
                .find({ receiptNo: { $regex: /^(RCPT|REC)\d+$/i } }, { projection: { receiptNo: 1, _id: 0 } })
                .toArray();

            let nextNum = 1;
            if (existing.length > 0) {
                const nums = existing
                    .map(f => parseInt((f.receiptNo || "").replace(/^(RCPT|REC)/i, ""), 10))
                    .filter(n => !isNaN(n));
                if (nums.length > 0) {
                    nextNum = Math.max(...nums) + 1;
                }
            }

            const generatedReceipt = "RCPT" + String(nextNum).padStart(3, "0");
            fee.receiptNo = generatedReceipt;

            // ── Calculate amounts & status ──────────────────────────────
            const total = Math.max(0, Number(fee.totalFee) || 0);
            const paid = Math.max(0, Number(fee.paidFee) || 0);
            const due = Math.max(0, total - paid);

            fee.totalFee = total;
            fee.paidFee = paid;
            fee.dueFee = due;

            if (due <= 0 && total > 0) {
                fee.status = "Paid";
            } else if (paid > 0 && due > 0) {
                fee.status = "Partial";
            } else {
                fee.status = "Pending";
            }

            fee.createdAt = new Date();
            fee.updatedAt = new Date();

            const result = await db.collection("fees").insertOne(fee);
            res.writeHead(201, { "Content-Type": "application/json" });
            res.end(JSON.stringify({
                success: true,
                message: "Fee Record Added Successfully",
                insertedId: result.insertedId,
                receiptNo: generatedReceipt
            }));
        } catch (error) {
            if (error.code === 11000) {
                res.writeHead(409, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({ success: false, message: "A fee receipt with this number already exists. Please try again." }));
            }
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, message: error.message }));
        }
    });
}

export async function updateFee(req, res, id) {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", async () => {
        try {
            const db = getDB();
            const fee = JSON.parse(body);
            delete fee._id;

            const total = Math.max(0, Number(fee.totalFee) || 0);
            const paid = Math.max(0, Number(fee.paidFee) || 0);
            const due = Math.max(0, total - paid);

            fee.totalFee = total;
            fee.paidFee = paid;
            fee.dueFee = due;

            if (due <= 0 && total > 0) {
                fee.status = "Paid";
            } else if (paid > 0 && due > 0) {
                fee.status = "Partial";
            } else {
                fee.status = "Pending";
            }

            fee.updatedAt = new Date();

            await db.collection("fees").updateOne(
                { _id: new ObjectId(id) },
                { $set: fee }
            );
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: true, message: "Fee Record Updated Successfully" }));
        } catch (error) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, message: error.message }));
        }
    });
}

export async function deleteFee(req, res, id) {
    try {
        const db = getDB();
        await db.collection("fees").deleteOne({ _id: new ObjectId(id) });
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: true, message: "Fee Record Deleted Successfully" }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

// =======================
// STUDY MATERIALS MODULE
// =======================

export async function getMaterials(req, res) {
    try {
        const db = getDB();
        const materials = await db.collection("materials").find({}).toArray();
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(materials));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function getMaterialById(req, res, id) {
    try {
        const db = getDB();
        const material = await db.collection("materials").findOne({ _id: new ObjectId(id) });
        if (!material) {
            res.writeHead(404, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Material Not Found" }));
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(material));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function addMaterial(req, res) {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", async () => {
        try {
            const db = getDB();
            const material = JSON.parse(body);
            const result = await db.collection("materials").insertOne(material);
            res.writeHead(201, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: true, message: "Material Added Successfully", insertedId: result.insertedId }));
        } catch (error) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, message: error.message }));
        }
    });
}

export async function deleteMaterial(req, res, id) {
    try {
        const db = getDB();
        await db.collection("materials").deleteOne({ _id: new ObjectId(id) });
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: true, message: "Material Deleted Successfully" }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

// =======================
// NOTICES MODULE
// =======================

export async function getNotices(req, res) {
    try {
        const db = getDB();
        const notices = await db.collection("notices").find({}).toArray();
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(notices));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function getNoticeById(req, res, id) {
    try {
        const db = getDB();
        const notice = await db.collection("notices").findOne({ _id: new ObjectId(id) });
        if (!notice) {
            res.writeHead(404, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Notice Not Found" }));
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(notice));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function addNotice(req, res) {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", async () => {
        try {
            const db = getDB();
            const notice = JSON.parse(body);
            const result = await db.collection("notices").insertOne(notice);
            res.writeHead(201, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: true, message: "Notice Added Successfully", insertedId: result.insertedId }));
        } catch (error) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, message: error.message }));
        }
    });
}

export async function updateNotice(req, res, id) {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", async () => {
        try {
            const db = getDB();
            const notice = JSON.parse(body);
            delete notice._id;
            await db.collection("notices").updateOne(
                { _id: new ObjectId(id) },
                { $set: notice }
            );
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: true, message: "Notice Updated Successfully" }));
        } catch (error) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, message: error.message }));
        }
    });
}

export async function deleteNotice(req, res, id) {
    try {
        const db = getDB();
        await db.collection("notices").deleteOne({ _id: new ObjectId(id) });
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: true, message: "Notice Deleted Successfully" }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}