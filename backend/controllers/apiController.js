import { ObjectId } from "mongodb";
import { getDB } from "../config/database.js";

async function getStudentScope(db, user) {
    if (String(user?.role || "").toLowerCase() !== "student") return {};
    const identity = [];
    if (user.referenceId) identity.push({ studentId: user.referenceId });
    if (user.email) identity.push({ email: String(user.email).toLowerCase() });
    const student = identity.length
        ? await db.collection("students").findOne({ $or: identity })
        : null;
    const ids = [user.referenceId, student?.studentId, student?._id ? String(student._id) : null]
        .filter(Boolean)
        .map(String);
    const clauses = ids.map(studentId => ({ studentId }));
    if (user.email) clauses.push({ studentEmail: String(user.email).toLowerCase() });
    return clauses.length ? { $or: clauses } : { studentId: "__no_student_record__" };
}

export async function home(req, res) {

    res.writeHead(200, {
        "Content-Type": "application/json"
    });

    res.end(JSON.stringify({
        success: true,
        message: "EduNest Backend Running Successfully"
    }));

}

export async function getStudents(req, res, user = null) {

    try {

        const db = getDB();

        const scope = await getStudentScope(db, user);
        const students = await db
            .collection("students")
            .find(scope)
            .toArray();

        const cache = {};
        const enriched = [];
        for (const student of students) {
            const out = { ...student };

            // Course Name
            let courseName = (out.courseName || out.course || "").trim();
            if (!courseName && out.courseId) {
                const key = `course_${out.courseId}`;
                if (!(key in cache)) cache[key] = await resolveReference(db, "courses", out.courseId, "courseCode");
                const c = cache[key];
                if (c) courseName = c.courseName || c.name;
            }
            out.courseName = courseName || "Not Available";
            out.course = out.courseName;

            // Batch Name
            let batchName = (out.batchName || out.batch || "").trim();
            if (!batchName && out.batchId) {
                const key = `batch_${out.batchId}`;
                if (!(key in cache)) cache[key] = await resolveReference(db, "batches", out.batchId, "batchCode");
                const b = cache[key];
                if (b) batchName = b.batchName || b.name;
            }
            out.batchName = batchName || "Not Available";
            out.batch = out.batchName;

            out.joiningDate = formatDateDDMMYYYY(out.joiningDate || out.createdAt);
            out.dobFormatted = formatDateDDMMYYYY(out.dob);

            // Format generic missing fields
            out.mobile = (out.mobile || "").trim() || "Not Available";
            out.gender = (out.gender || "").trim() || "Not Available";
            out.status = (out.status || "").trim() || "Not Available";

            enriched.push(out);
        }

        res.writeHead(200, {
            "Content-Type": "application/json"
        });

        res.end(JSON.stringify(enriched));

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

export async function getStudentById(req, res, id, user = null) {

    try {

        const db = getDB();

        const ownership = String(user?.role || "").toLowerCase() === "student"
            ? await getStudentScope(db, user)
            : {};
        const student = await db
            .collection("students")
            .findOne({
                _id: new ObjectId(id),
                ...ownership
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

export async function updateStudent(req, res, id, user = null) {

    let body = "";

    req.on("data", chunk => {

        body += chunk;

    });

    req.on("end", async () => {

        try {

            const db = getDB();

            const student = JSON.parse(body);
            delete student._id;
            delete student.tenantId;

            if (String(user?.role || "").toLowerCase() === "student") {
                const ownership = await getStudentScope(db, user);
                const ownsStudent = await db.collection("students").findOne({
                    _id: new ObjectId(id),
                    ...ownership
                });
                if (!ownsStudent) {
                    res.writeHead(404, { "Content-Type": "application/json" });
                    return res.end(JSON.stringify({ success: false, message: "Student Not Found" }));
                }
            }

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

        const enriched = teachers.map(t => {
            const out = { ...t };
            out.joiningDateFormatted = formatDateDDMMYYYY(out.joiningDate || out.createdAt);
            out.dobFormatted = formatDateDDMMYYYY(out.dob);

            out.mobile = (out.mobile || "").trim() || "Not Available";
            out.gender = (out.gender || "").trim() || "Not Available";
            out.qualification = (out.qualification || "").trim() || "Not Available";
            out.specialization = (out.specialization || "").trim() || "Not Available";
            out.status = (out.status || "").trim() || "Not Available";
            out.experience = (out.experience || "").trim() || "Not Available";

            // To prevent fallback to "—" in frontend if it only checks truthiness
            if (out.experience === "Not Available") {
                out.experience = "0"; // so it says "0 Years" instead of "— Years"
            }

            return out;
        });

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(enriched));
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

        const enriched = courses.map(c => {
            const out = { ...c };

            out.description = (out.description || "").trim() || "Not Available";
            out.duration = (out.duration || "").trim() || "Not Available";
            out.fee = out.fee != null ? out.fee : "Not Available";
            out.status = (out.status || "").trim() || "Not Available";

            return out;
        });

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(enriched));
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

        const cache = {};
        const enriched = [];
        for (const batch of batches) {
            const out = { ...batch };

            // Course Name
            let courseName = (out.courseName || out.course || "").trim();
            if (!courseName && out.courseId) {
                const key = `course_${out.courseId}`;
                if (!(key in cache)) cache[key] = await resolveReference(db, "courses", out.courseId, "courseCode");
                const c = cache[key];
                if (c) courseName = c.courseName || c.name;
            }
            out.courseName = courseName || "Not Available";
            out.course = out.courseName;

            // Teacher Name
            let teacherName = (out.teacherName || out.teacher || "").trim();
            if (!teacherName && out.teacherId) {
                const key = `teacher_${out.teacherId}`;
                if (!(key in cache)) cache[key] = await resolveReference(db, "teachers", out.teacherId, "teacherId");
                const t = cache[key];
                if (t) teacherName = `${t.firstName || ""} ${t.lastName || ""}`.trim();
            }
            out.teacherName = teacherName || "Not Available";
            out.teacher = out.teacherName;

            out.startDateFormatted = formatDateDDMMYYYY(out.startDate);
            out.endDateFormatted = formatDateDDMMYYYY(out.endDate);

            // Format generic missing fields
            out.timing = (out.timing || "").trim() || "Not Available";
            out.room = (out.room || "").trim() || "Not Available";
            out.status = (out.status || "").trim() || "Not Available";

            enriched.push(out);
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(enriched));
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

            // ── Auto-generate a unique batchCode server-side ─────────────
            const existing = await db
                .collection("batches")
                .find({ $or: [{ batchCode: { $regex: /^BAT\d+$/i } }, { batchId: { $regex: /^BAT\d+$/i } }] }, { projection: { batchCode: 1, batchId: 1, _id: 0 } })
                .toArray();

            let nextNum = 1;
            if (existing.length > 0) {
                const nums = existing
                    .map(b => {
                        const code = b.batchCode || b.batchId || "";
                        return parseInt(code.replace(/^BAT/i, ""), 10);
                    })
                    .filter(n => !isNaN(n));
                if (nums.length > 0) {
                    nextNum = Math.max(...nums) + 1;
                }
            }

            const generatedId = "BAT" + String(nextNum).padStart(3, "0");
            batch.batchCode = generatedId;
            batch.batchId = generatedId;
            batch.createdAt = new Date().toISOString();
            // ─────────────────────────────────────────────────────────────

            const result = await db.collection("batches").insertOne(batch);
            res.writeHead(201, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: true, message: "Batch Added Successfully", insertedId: result.insertedId, batchCode: generatedId }));
        } catch (error) {
            if (error.code === 11000) {
                res.writeHead(409, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({ success: false, message: "A batch with this code already exists. Please try again." }));
            }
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

export async function getAttendance(req, res, user = null) {
    try {
        const db = getDB();
        const scope = await getStudentScope(db, user);
        const records = await db.collection("attendance").find(scope).sort({ createdAt: -1 }).toArray();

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

export async function getAttendanceById(req, res, id, user = null) {
    try {
        const db = getDB();
        const ownership = await getStudentScope(db, user);
        const record = await db.collection("attendance").findOne({ _id: new ObjectId(id), ...ownership });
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

export async function getFees(req, res, user = null) {
    try {
        const db = getDB();
        const scope = await getStudentScope(db, user);
        const fees = await db.collection("fees").find(scope).sort({ createdAt: -1 }).toArray();

        const cache = {};
        const enriched = [];
        for (const fee of fees) {
            const out = { ...fee };

            // Student Name
            let studentName = (out.studentName || out.student || "").trim();
            if (!studentName && out.studentId) {
                const key = `student_${out.studentId}`;
                if (!(key in cache)) {
                    const byCode = await db.collection("students").findOne({ studentId: { $regex: new RegExp(`^${out.studentId}$`, "i") } });
                    if (byCode) cache[key] = byCode;
                    else cache[key] = await resolveReference(db, "students", out.studentId, "studentId");
                }
                const s = cache[key];
                if (s) studentName = `${s.firstName || ""} ${s.lastName || ""}`.trim();
            }
            out.studentName = studentName || "Not Available";
            out.student = out.studentName;

            out.paymentDateFormatted = formatDateDDMMYYYY(out.paymentDate || out.createdAt);

            // Format generic missing fields
            out.course = (out.course || "").trim() || "Not Available";
            out.batch = (out.batch || "").trim() || "Not Available";
            out.paymentMode = (out.paymentMode || "").trim() || "Not Available";
            out.status = (out.status || "").trim() || "Pending";

            enriched.push(out);
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(enriched));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function getFeeById(req, res, id, user = null) {
    try {
        const db = getDB();
        const ownership = await getStudentScope(db, user);
        const fee = await db.collection("fees").findOne({ _id: new ObjectId(id), ...ownership });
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

// ── Helpers (local to this module — do not affect any other module) ────────

function isValidObjectId(value) {
    return typeof value === "string" && /^[0-9a-fA-F]{24}$/.test(value);
}

// Resolves a Course / Batch / Teacher reference by Mongo _id first,
// then falls back to matching a business "code" field (courseCode, batchCode,
// teacherId, etc.) so it works regardless of which identifier the client sent.
async function resolveReference(db, collectionName, value, codeField) {
    if (!value || String(value).trim() === "") return null;

    try {
        if (isValidObjectId(value)) {
            const byId = await db.collection(collectionName).findOne({ _id: new ObjectId(value) });
            if (byId) return byId;
        }

        if (codeField) {
            const byCode = await db.collection(collectionName).findOne({
                [codeField]: { $regex: new RegExp(`^${value}$`, "i") }
            });
            if (byCode) return byCode;
        }
    } catch (error) {
        // Malformed id / regex input — treat as "not found" instead of crashing
        return null;
    }

    return null;
}

// Formats any Date / ISO string / timestamp as DD/MM/YYYY.
// Returns "Not Available" if the value is missing or invalid.
function formatDateDDMMYYYY(dateValue) {
    if (!dateValue) return "Not Available";
    const d = new Date(dateValue);
    if (isNaN(d.getTime())) return "Not Available";
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
}

// Ensures a single material document always has complete, readable fields.
// Uses names already saved on the document (fast path for new records) and
// falls back to live lookups against teachers/courses/batches for older
// records that only stored raw IDs. `cache` avoids repeat lookups when
// enriching a whole list.
async function enrichMaterial(db, material, cache = {}) {
    const out = { ...material };

    // ---- Teacher / Uploaded By ----
    let uploadedBy = material.uploadedBy && material.uploadedBy.trim() !== ""
        ? material.uploadedBy
        : null;

    if (!uploadedBy && material.teacherId) {
        const key = `teacher_${material.teacherId}`;
        if (!(key in cache)) {
            cache[key] = await resolveReference(db, "teachers", material.teacherId, "teacherId");
        }
        const teacher = cache[key];
        if (teacher) {
            uploadedBy = `${teacher.firstName || ""} ${teacher.lastName || ""}`.trim();
        }
    }
    out.uploadedBy = uploadedBy && uploadedBy !== "" ? uploadedBy : "Not Available";

    // ---- Course ----
    let courseName = material.courseName && material.courseName.trim() !== ""
        ? material.courseName
        : null;

    if (!courseName && material.courseId) {
        const key = `course_${material.courseId}`;
        if (!(key in cache)) {
            cache[key] = await resolveReference(db, "courses", material.courseId, "courseCode");
        }
        const course = cache[key];
        if (course) {
            courseName = course.courseName || course.name || null;
        }
    }
    // Legacy records that stored a plain course name string in `course`
    if (!courseName && material.course) {
        courseName = material.course;
    }
    out.courseName = courseName && courseName !== "" ? courseName : "Not Available";

    // ---- Batch ----
    let batchName = material.batchName && material.batchName.trim() !== ""
        ? material.batchName
        : null;

    if (!batchName && material.batchId) {
        const key = `batch_${material.batchId}`;
        if (!(key in cache)) {
            cache[key] = await resolveReference(db, "batches", material.batchId, "batchCode");
        }
        const batch = cache[key];
        if (batch) {
            batchName = batch.batchName || batch.name || null;
        }
    }
    if (!batchName && material.batch) {
        batchName = material.batch;
    }
    out.batchName = batchName && batchName !== "" ? batchName : "Not Available";

    // ---- Simple text fields — never show blank / "—" ----
    out.subject = material.subject && material.subject.trim() !== "" ? material.subject : "Not Available";
    out.materialType = material.materialType || material.type || "Not Available";
    out.description = material.description && material.description.trim() !== "" ? material.description : "Not Available";
    out.fileName = material.fileName && material.fileName.trim() !== "" ? material.fileName : "Not Available";
    out.fileUrl = material.fileUrl || "";

    // ---- Upload Date (DD/MM/YYYY) ----
    out.uploadDateFormatted = formatDateDDMMYYYY(material.uploadDate || material.createdAt);

    return out;
}

export async function getMaterials(req, res, user = null) {
    try {
        const db = getDB();
        let query = {};
        if (String(user?.role || "").toLowerCase() === "student") {
            const studentScope = await getStudentScope(db, user);
            const student = await db.collection("students").findOne(studentScope);
            const courseBatch = [];
            if (student?.courseId) courseBatch.push({ courseId: student.courseId });
            if (student?.batchId) courseBatch.push({ batchId: student.batchId });
            query = courseBatch.length
                ? { $or: [...courseBatch, { audience: "All" }] }
                : { _id: null };
        }
        const materials = await db
            .collection("materials")
            .find(query)
            .sort({ createdAt: -1 })
            .toArray();

        const cache = {};
        const enriched = [];
        for (const material of materials) {
            enriched.push(await enrichMaterial(db, material, cache));
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(enriched));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function getMaterialById(req, res, id, user = null) {
    try {
        if (!isValidObjectId(id)) {
            res.writeHead(400, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Invalid Material Id" }));
        }

        const db = getDB();
        let query = { _id: new ObjectId(id) };
        if (String(user?.role || "").toLowerCase() === "student") {
            const student = await db.collection("students").findOne(await getStudentScope(db, user));
            const allowed = [];
            if (student?.courseId) allowed.push({ courseId: student.courseId });
            if (student?.batchId) allowed.push({ batchId: student.batchId });
            allowed.push({ audience: "All" });
            query = { ...query, $or: allowed };
        }
        const material = await db.collection("materials").findOne(query);

        if (!material) {
            res.writeHead(404, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Material Not Found" }));
        }

        const enriched = await enrichMaterial(db, material, {});
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(enriched));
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

            // ── Validate only truly required fields ──────────────────────
            if (!material.title || String(material.title).trim() === "") {
                res.writeHead(400, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({ success: false, message: "Title is required." }));
            }
            if (!material.materialType || String(material.materialType).trim() === "") {
                res.writeHead(400, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({ success: false, message: "Material Type is required." }));
            }
            // teacherId OR uploadedBy must be present
            if ((!material.teacherId || String(material.teacherId).trim() === "") &&
                (!material.uploadedBy || String(material.uploadedBy).trim() === "")) {
                res.writeHead(400, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({ success: false, message: "Teacher / Uploaded By is required." }));
            }

            // ── Resolve Teacher ──────────────────────────────────────────
            let uploadedBy = (material.uploadedBy || "").trim();
            let resolvedTeacherId = (material.teacherId || "").trim();

            if (resolvedTeacherId) {
                const teacher = await resolveReference(db, "teachers", resolvedTeacherId, "teacherId");
                if (teacher) {
                    uploadedBy = `${teacher.firstName || ""} ${teacher.lastName || ""}`.trim() || uploadedBy;
                    resolvedTeacherId = teacher.teacherId || resolvedTeacherId;
                }
            }
            if (!uploadedBy) uploadedBy = "Not Available";

            // ── Resolve Course (optional) ────────────────────────────────
            let resolvedCourseId = (material.courseId || "").trim();
            let courseName = (material.courseName || "").trim();

            if (resolvedCourseId) {
                const course = await resolveReference(db, "courses", resolvedCourseId, "courseCode");
                if (course) {
                    courseName = course.courseName || course.name || courseName;
                    resolvedCourseId = (course.courseCode || course.courseId || resolvedCourseId);
                }
            }
            if (!courseName && material.course) courseName = material.course;
            if (!courseName) courseName = "Not Available";

            // ── Resolve Batch (optional) ─────────────────────────────────
            let resolvedBatchId = (material.batchId || "").trim();
            let batchName = (material.batchName || "").trim();

            if (resolvedBatchId) {
                const batch = await resolveReference(db, "batches", resolvedBatchId, "batchCode");
                if (batch) {
                    batchName = batch.batchName || batch.name || batchName;
                    resolvedBatchId = (batch.batchCode || batch.batchId || resolvedBatchId);
                }
            }
            if (!batchName && material.batch) batchName = material.batch;
            if (!batchName) batchName = "Not Available";

            // ── Subject ──────────────────────────────────────────────────
            const subject = (material.subject || "").trim() || courseName;

            // ── Auto-generate a unique materialId server-side ────────────
            const existing = await db
                .collection("materials")
                .find({ materialId: { $regex: /^MAT\d+$/i } }, { projection: { materialId: 1, _id: 0 } })
                .toArray();

            let nextNum = 1;
            if (existing.length > 0) {
                const nums = existing
                    .map(m => parseInt((m.materialId || "").replace(/^MAT/i, ""), 10))
                    .filter(n => !isNaN(n));
                if (nums.length > 0) nextNum = Math.max(...nums) + 1;
            }

            const generatedId = "MAT" + String(nextNum).padStart(3, "0");
            // ─────────────────────────────────────────────────────────────

            const now = new Date();

            const doc = {
                materialId: generatedId,
                title: String(material.title).trim(),
                subject,
                courseId: resolvedCourseId || "",
                courseName,
                batchId: resolvedBatchId || "",
                batchName,
                teacherId: resolvedTeacherId || "",
                uploadedBy,
                materialType: (material.materialType || "Document").trim(),
                fileName: (material.fileName || "").trim(),
                fileUrl: (material.fileUrl || "").trim(),
                description: (material.description || "").trim(),
                uploadDate: material.uploadDate ? new Date(material.uploadDate) : now,
                status: material.status || "Active",
                createdAt: now,
                updatedAt: now
            };

            const result = await db.collection("materials").insertOne(doc);

            res.writeHead(201, { "Content-Type": "application/json" });
            res.end(JSON.stringify({
                success: true,
                message: "Material Uploaded Successfully",
                insertedId: result.insertedId,
                materialId: generatedId
            }));
        } catch (error) {
            if (error.code === 11000) {
                res.writeHead(409, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({ success: false, message: "A material with this ID already exists. Please try again." }));
            }
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, message: error.message }));
        }
    });
}


export async function deleteMaterial(req, res, id) {
    try {
        if (!isValidObjectId(id)) {
            res.writeHead(400, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Invalid Material Id" }));
        }

        const db = getDB();
        const result = await db.collection("materials").deleteOne({ _id: new ObjectId(id) });

        if (result.deletedCount === 0) {
            res.writeHead(404, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Material Not Found" }));
        }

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

export async function getNotices(req, res, user = null) {
    try {
        const db = getDB();
        let query = {};
        if (String(user?.role || "").toLowerCase() === "student") {
            query = { audience: { $in: ["All", "Student", "Students", "student", "students", ""] } };
        }
        const notices = await db.collection("notices").find(query).sort({ createdAt: -1 }).toArray();

        const enriched = notices.map(notice => {
            const out = { ...notice };
            out.dateFormatted = formatDateDDMMYYYY(out.date || out.createdAt);

            // Format generic missing fields
            out.title = (out.title || "").trim() || "Not Available";
            out.description = (out.description || "").trim() || "Not Available";
            out.postedBy = (out.postedBy || "").trim() || "Admin";
            out.status = (out.status || "").trim() || "Active";

            return out;
        });

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(enriched));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function getNoticeById(req, res, id, user = null) {
    try {
        const db = getDB();
        let query = { _id: new ObjectId(id) };
        if (String(user?.role || "").toLowerCase() === "student") {
            query.audience = { $in: ["All", "Student", "Students", "student", "students", ""] };
        }
        const notice = await db.collection("notices").findOne(query);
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

            // ── Auto-generate a unique noticeId server-side ─────────────
            const existing = await db
                .collection("notices")
                .find({ noticeId: { $regex: /^NOT\d+$/i } }, { projection: { noticeId: 1, _id: 0 } })
                .toArray();

            let nextNum = 1;
            if (existing.length > 0) {
                const nums = existing
                    .map(n => parseInt((n.noticeId || "").replace(/^NOT/i, ""), 10))
                    .filter(n => !isNaN(n));
                if (nums.length > 0) nextNum = Math.max(...nums) + 1;
            }

            const generatedId = "NOT" + String(nextNum).padStart(3, "0");
            notice.noticeId = generatedId;
            notice.createdAt = new Date().toISOString();
            // ─────────────────────────────────────────────────────────────

            const result = await db.collection("notices").insertOne(notice);
            res.writeHead(201, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: true, message: "Notice Added Successfully", insertedId: result.insertedId, noticeId: generatedId }));
        } catch (error) {
            if (error.code === 11000) {
                res.writeHead(409, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({ success: false, message: "A notice with this ID already exists. Please try again." }));
            }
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
