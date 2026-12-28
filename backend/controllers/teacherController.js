import { ObjectId } from "mongodb";
import { getDB } from "../config/database.js";
import { hashPassword } from "../utils/password.js";
import { isValidObjectId, formatDateDDMMYYYY, nextSequentialId } from "../utils/helpers.js";
import { createNotification } from "./notificationController.js";
import { emitEvent } from "../services/socketService.js";
import { validateRequired, validateEmail, validateMobile } from "../utils/validate.js";

function enrichTeacher(t) {
    const out = { ...t };

    let firstName = (t.firstName || "").trim();
    let lastName = (t.lastName || "").trim();
    let fullName = (t.fullName || t.name || "").trim();

    if (!fullName && (firstName || lastName)) {
        fullName = `${firstName} ${lastName}`.trim();
    } else if (fullName && (!firstName || !lastName)) {
        const parts = fullName.split(" ").filter(Boolean);
        if (!firstName) firstName = parts[0] || "";
        if (!lastName) lastName = parts.slice(1).join(" ") || "";
    }

    out.firstName = firstName || (fullName ? fullName.split(" ")[0] : "Not Available");
    out.lastName = lastName || (fullName ? fullName.split(" ").slice(1).join(" ") : "");
    out.fullName = fullName || (firstName ? `${firstName} ${lastName}`.trim() : "Not Available");
    out.name = out.fullName;

    out.joiningDateFormatted = formatDateDDMMYYYY(out.joiningDate || out.createdAt);
    out.dobFormatted = formatDateDDMMYYYY(out.dob || out.dateOfBirth);

    out.mobile = out.mobile !== undefined && out.mobile !== null && String(out.mobile).trim() !== ""
        ? String(out.mobile).trim()
        : "Not Available";

    out.gender = out.gender !== undefined && out.gender !== null && String(out.gender).trim() !== ""
        ? String(out.gender).trim()
        : "Not Available";

    out.qualification = out.qualification !== undefined && out.qualification !== null && String(out.qualification).trim() !== ""
        ? String(out.qualification).trim()
        : "Not Available";

    out.specialization = out.specialization !== undefined && out.specialization !== null && String(out.specialization).trim() !== ""
        ? String(out.specialization).trim()
        : (out.subject !== undefined && out.subject !== null && String(out.subject).trim() !== "" ? String(out.subject).trim() : "Not Available");

    out.subject = out.subject !== undefined && out.subject !== null && String(out.subject).trim() !== ""
        ? String(out.subject).trim()
        : out.specialization;

    out.status = out.status !== undefined && out.status !== null && String(out.status).trim() !== ""
        ? String(out.status).trim()
        : "Active";

    out.address = out.address !== undefined && out.address !== null && String(out.address).trim() !== ""
        ? String(out.address).trim()
        : "Not Available";

    out.experience = (out.experience !== undefined && out.experience !== null && String(out.experience).trim() !== "")
        ? String(out.experience)
        : "0";

    out.profilePhoto = out.profilePhoto || out.photo || "";
    out.photo = out.profilePhoto || out.photo || "";

    return out;
}

export async function getTeachers(req, res) {
    const db = getDB();
    const teachers = await db.collection("teachers").find({}).toArray();
    res.status(200).json(teachers.map(enrichTeacher));
}

export async function getTeacherById(req, res) {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
        return res.status(400).json({ success: false, message: "Invalid Teacher Id" });
    }
    const db = getDB();
    const teacher = await db.collection("teachers").findOne({ _id: new ObjectId(id) });
    if (!teacher) {
        return res.status(404).json({ success: false, message: "Teacher Not Found" });
    }
    res.status(200).json(enrichTeacher(teacher));
}

// GET /teachers/profile — resolves the logged-in teacher's own profile.
// Matching priority: referenceId → teacherId → email.
export async function getTeacherProfile(req, res) {
    const db = getDB();
    const referenceId = (req.query.referenceId || "").trim();
    const teacherIdParam = (req.query.teacherId || "").trim();
    const email = (req.query.email || "").trim().toLowerCase();

    if (!referenceId && !teacherIdParam && !email) {
        return res.status(400).json({ success: false, message: "referenceId, teacherId or email is required" });
    }

    let teacher = null;
    const idToMatch = referenceId || teacherIdParam;

    if (idToMatch) {
        teacher = await db.collection("teachers").findOne({
            teacherId: { $regex: new RegExp(`^${idToMatch}$`, "i") }
        });
    }

    if (!teacher && email) {
        teacher = await db.collection("teachers").findOne({
            email: { $regex: new RegExp(`^${email}$`, "i") }
        });
    }

    if (!teacher) {
        return res.status(404).json({
            success: false,
            message: "No teacher profile found. Please ask the Admin to create your profile."
        });
    }

    res.status(200).json(enrichTeacher(teacher));
}

export async function addTeacher(req, res) {
    const db = getDB();
    const teacher = req.body || {};

    let firstName = (teacher.firstName || "").trim();
    let lastName = (teacher.lastName || "").trim();
    let fullName = (teacher.fullName || teacher.name || "").trim();

    if ((!firstName || !lastName) && fullName) {
        const parts = fullName.split(" ").filter(Boolean);
        if (!firstName) firstName = parts[0] || "";
        if (!lastName) lastName = parts.slice(1).join(" ") || "";
    }

    if (!firstName || !lastName) {
        return res.status(400).json({ success: false, message: "First name and last name are required." });
    }

    // Validate specialization is required
    const specializationVal = (teacher.specialization || teacher.subject || "").trim();
    if (!specializationVal) {
        return res.status(400).json({ success: false, message: "Specialization / Subject is required." });
    }

    // Validate email format if provided
    if ((teacher.email || "").trim()) {
        const emailErr = validateEmail(teacher.email, false);
        if (emailErr) return res.status(400).json({ success: false, message: emailErr });
        // Duplicate email check
        const dup = await db.collection("users").findOne({ email: teacher.email.trim().toLowerCase() });
        if (dup) return res.status(409).json({ success: false, message: "This email address is already registered." });
    }

    // Validate mobile format if provided
    if ((teacher.mobile || "").trim()) {
        const mobileErr = validateMobile(teacher.mobile, false);
        if (mobileErr) return res.status(400).json({ success: false, message: mobileErr });
    }

    // Validate Date of Birth: cannot be a future date
    const rawDob = teacher.dob || teacher.dateOfBirth;
    if (rawDob) {
        const parsedDob = new Date(rawDob);
        if (!isNaN(parsedDob.getTime())) {
            const now = new Date();
            if (parsedDob > now) {
                return res.status(400).json({ success: false, message: "Date of Birth cannot be in the future." });
            }
        }
    }

    // Validate experience & salary as non-negative
    if (teacher.experience !== undefined && teacher.experience !== null && String(teacher.experience).trim() !== "") {
        const expNum = Number(teacher.experience);
        if (isNaN(expNum) || expNum < 0) {
            return res.status(400).json({ success: false, message: "Experience must be a non-negative number." });
        }
    }
    if (teacher.salary !== undefined && teacher.salary !== null && String(teacher.salary).trim() !== "") {
        const salNum = Number(teacher.salary);
        if (isNaN(salNum) || salNum < 0) {
            return res.status(400).json({ success: false, message: "Salary must be a non-negative amount." });
        }
    }

    teacher.firstName = firstName;
    teacher.lastName = lastName;
    teacher.fullName = `${firstName} ${lastName}`.trim();

    const generatedId = await nextSequentialId(db, "teachers", "teacherId", "TCH");
    teacher.teacherId = generatedId;
    teacher.createdAt = new Date().toISOString();
    teacher.updatedAt = new Date().toISOString();

    // Priority: admin-set password → mobile number → TeacherID@123
    const adminPassword = (teacher.loginPassword || teacher.password || "").trim();
    delete teacher.loginPassword;
    delete teacher.password;
    delete teacher.confirmPassword;

    const result = await db.collection("teachers").insertOne(teacher);

    // Fire admin notification in background (non-blocking)
    createNotification(db, {
        recipientRole: "admin",
        title: `New Teacher Added: ${teacher.firstName} ${teacher.lastName}`,
        message: `Teacher ${teacher.firstName} ${teacher.lastName} (${generatedId}) has been added to the system.`,
        type: "success",
        link: "/admin/teachers",
        relatedId: generatedId
    }).catch(err => console.error("Notification hook error:", err));

    // ── Also create a login account so the teacher can actually sign in ──
    let loginCreated = false;
    let tempPassword = null;
    const email = (teacher.email || "").trim().toLowerCase();

    if (email) {
        const existingUser = await db.collection("users").findOne({ email });
        if (!existingUser) {
            tempPassword = adminPassword
                ? adminPassword
                : (/^\d{10}$/.test(String(teacher.mobile || "")) ? String(teacher.mobile) : `${generatedId}@123`);
            await db.collection("users").insertOne({
                userId: `USR${Date.now().toString().slice(-6)}`,
                firstName: teacher.firstName,
                lastName: teacher.lastName,
                mobile: teacher.mobile || "",
                email,
                gender: teacher.gender || "",
                password: hashPassword(tempPassword),
                role: "teacher",
                referenceId: generatedId,
                status: teacher.status || "Active",
                profilePhoto: teacher.profilePhoto || teacher.photo || "",
                photo: teacher.profilePhoto || teacher.photo || "",
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            });
            loginCreated = true;
        }
    }

    emitEvent("teacher:created", {
        teacherId: generatedId,
        firstName: teacher.firstName,
        lastName: teacher.lastName,
        subject: teacher.subject || teacher.specialization,
    });

    res.status(201).json({
        success: true,
        message: "Teacher Added Successfully",
        insertedId: result.insertedId,
        teacherId: generatedId,
        loginCreated,
        tempPassword: loginCreated ? tempPassword : undefined,
        loginNote: !email
            ? "No email was provided, so no login account was created for this teacher."
            : (loginCreated
                ? `A login account was created. Share these credentials with the teacher: ${email} / ${tempPassword}`
                : "An account with this email already exists — it was left unchanged.")
    });
}

export async function updateTeacher(req, res) {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
        return res.status(400).json({ success: false, message: "Invalid Teacher Id" });
    }

    const db = getDB();
    const teacher = { ...req.body };
    delete teacher._id;
    delete teacher.teacherId; // Never allow the unique teacherId to be overwritten
    teacher.updatedAt = new Date().toISOString();

    // Normalize firstName, lastName, fullName
    let firstName = teacher.firstName !== undefined ? String(teacher.firstName).trim() : null;
    let lastName = teacher.lastName !== undefined ? String(teacher.lastName).trim() : null;
    let fullName = teacher.fullName !== undefined ? String(teacher.fullName).trim() : null;

    if (fullName && (!firstName || !lastName)) {
        const parts = fullName.split(" ").filter(Boolean);
        if (!firstName) firstName = parts[0] || "";
        if (!lastName) lastName = parts.slice(1).join(" ") || "";
    }
    if (firstName !== null) teacher.firstName = firstName;
    if (lastName !== null) teacher.lastName = lastName;
    if (firstName && lastName) {
        teacher.fullName = `${firstName} ${lastName}`.trim();
    } else if (fullName) {
        teacher.fullName = fullName;
    }

    // Validate DOB if updated
    const rawDob = teacher.dob || teacher.dateOfBirth;
    if (rawDob) {
        const parsedDob = new Date(rawDob);
        if (!isNaN(parsedDob.getTime()) && parsedDob > new Date()) {
            return res.status(400).json({ success: false, message: "Date of Birth cannot be in the future." });
        }
    }

    const plainPassword = (teacher.loginPassword || teacher.password || "").trim();
    delete teacher.loginPassword;
    delete teacher.password;
    delete teacher.confirmPassword;

    const existing = await db.collection("teachers").findOne({ _id: new ObjectId(id) });
    if (!existing) {
        return res.status(404).json({ success: false, message: "Teacher Not Found" });
    }

    await db.collection("teachers").updateOne({ _id: new ObjectId(id) }, { $set: teacher });

    if (existing) {
        const userUpdate = {};
        if (teacher.firstName) userUpdate.firstName = teacher.firstName;
        if (teacher.lastName) userUpdate.lastName = teacher.lastName;
        if (teacher.fullName || (teacher.firstName && teacher.lastName)) {
            userUpdate.fullName = teacher.fullName || `${teacher.firstName} ${teacher.lastName}`.trim();
        }
        if (teacher.status) userUpdate.status = teacher.status;
        if (teacher.profilePhoto || teacher.photo) {
            userUpdate.profilePhoto = teacher.profilePhoto || teacher.photo;
            userUpdate.photo = teacher.profilePhoto || teacher.photo;
        }
        if (plainPassword) {
            userUpdate.password = hashPassword(plainPassword);
        }
        if (Object.keys(userUpdate).length > 0) {
            const updateFilter = [];
            if (existing.teacherId) updateFilter.push({ referenceId: existing.teacherId, role: "teacher" });
            if (existing.email) updateFilter.push({ email: existing.email.toLowerCase(), role: "teacher" });
            if (updateFilter.length > 0) {
                await db.collection("users").updateMany(
                    { $or: updateFilter },
                    { $set: userUpdate }
                );
            }
        }
    }

    emitEvent("teacher:updated", {
        teacherId: existing.teacherId,
        id
    });

    res.status(200).json({ success: true, message: "Teacher Updated Successfully" });
}

export async function deleteTeacher(req, res) {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
        return res.status(400).json({ success: false, message: "Invalid Teacher Id" });
    }

    const db = getDB();
    const existing = await db.collection("teachers").findOne({ _id: new ObjectId(id) });
    const result = await db.collection("teachers").deleteOne({ _id: new ObjectId(id) });

    if (result.deletedCount === 0) {
        return res.status(404).json({ success: false, message: "Teacher Found" });
    }

    if (existing) {
        const delConditions = [];
        if (existing.teacherId) delConditions.push({ referenceId: existing.teacherId, role: "teacher" });
        if (existing.email) delConditions.push({ email: existing.email.toLowerCase(), role: "teacher" });
        if (delConditions.length > 0) {
            await db.collection("users").deleteMany({ $or: delConditions });
        }
    }

    emitEvent("teacher:deleted", {
        teacherId: existing?.teacherId,
        id
    });

    res.status(200).json({ success: true, message: "Teacher Deleted Successfully" });
}
