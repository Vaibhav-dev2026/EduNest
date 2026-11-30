import { getDB } from "../config/database.js";
import { generateToken } from "../utils/token.js";
import { hashPassword, verifyPassword, isHashed } from "../utils/password.js";
import { nextSequentialId, resolveReference } from "../utils/helpers.js";

const ID_RULES = {
    teacher: { collection: "teachers", field: "teacherId", prefix: "TCH" },
    student: { collection: "students", field: "studentId", prefix: "EDU" }
};

export async function login(req, res) {
    const { email, password } = req.body || {};

    if (!email || !password) {
        return res.status(400).json({ success: false, message: "Email and password are required" });
    }

    const db = getDB();
    const user = await db.collection("users").findOne({ email: String(email).toLowerCase() });

    if (!user || !verifyPassword(password, user.password)) {
        return res.status(401).json({ success: false, message: "Invalid email or password" });
    }

    if (user.status !== "Active") {
        return res.status(403).json({ success: false, message: "Account is inactive. Contact Administrator." });
    }

    // Transparently upgrade legacy plain-text passwords to a hash on next successful login
    if (!isHashed(user.password)) {
        await db.collection("users").updateOne(
            { _id: user._id },
            { $set: { password: hashPassword(password) } }
        );
    }

    let profilePhoto = user.profilePhoto || user.photo || "";
    let resolvedFullName = `${user.firstName || ""} ${user.lastName || ""}`.trim() || user.fullName || "";

    // Resolve linked profile photo and name if missing
    if (user.role === "teacher") {
        const teacherRef = user.referenceId || user.teacherId;
        let teacher = null;
        if (teacherRef) teacher = await resolveReference(db, "teachers", teacherRef, "teacherId");
        if (!teacher) teacher = await db.collection("teachers").findOne({ email: user.email });
        if (teacher) {
            if (!profilePhoto && (teacher.profilePhoto || teacher.photo)) {
                profilePhoto = teacher.profilePhoto || teacher.photo;
            }
            if (!resolvedFullName && (teacher.firstName || teacher.lastName)) {
                resolvedFullName = `${teacher.firstName || ""} ${teacher.lastName || ""}`.trim();
            }
        }
    } else if (user.role === "student") {
        const studentRef = user.referenceId || user.studentId;
        let student = null;
        if (studentRef) student = await resolveReference(db, "students", studentRef, "studentId");
        if (!student) student = await db.collection("students").findOne({ email: user.email });
        if (student) {
            if (!profilePhoto && (student.profilePhoto || student.photo)) {
                profilePhoto = student.profilePhoto || student.photo;
            }
            if (!resolvedFullName && (student.firstName || student.lastName)) {
                resolvedFullName = `${student.firstName || ""} ${student.lastName || ""}`.trim();
            }
        }
    }

    const token = generateToken(user);

    res.status(200).json({
        success: true,
        message: "Login successful",
        token,
        user: {
            id: user._id,
            _id: user._id,
            userId: user.userId,
            firstName: user.firstName,
            lastName: user.lastName,
            fullName: resolvedFullName || `${user.firstName || ""} ${user.lastName || ""}`.trim() || "User",
            email: user.email,
            role: user.role,
            referenceId: user.referenceId,
            status: user.status,
            profilePhoto,
            photo: profilePhoto
        }
    });
}

export async function signup(req, res) {
    const data = req.body || {};

    if (!data.email || !data.password) {
        return res.status(400).json({ success: false, message: "Email and password are required" });
    }

    const db = getDB();
    const emailLower = String(data.email).toLowerCase();

    const existingUser = await db.collection("users").findOne({ email: emailLower });
    if (existingUser) {
        return res.status(409).json({ success: false, message: "Email is already registered" });
    }

    const nameParts = (data.fullName || "").trim().split(" ").filter(Boolean);
    const firstName = nameParts[0] || "";
    const lastName = nameParts.slice(1).join(" ") || "";

    const allowedRoles = ["admin", "teacher", "student"];
    const incomingRole = (data.role || "").toLowerCase();
    const userRole = allowedRoles.includes(incomingRole) ? incomingRole : "student";

    let referenceId = null;
    if (ID_RULES[userRole]) {
        const rule = ID_RULES[userRole];
        referenceId = await nextSequentialId(db, rule.collection, rule.field, rule.prefix);
    }

    const now = new Date().toISOString();

    const newUser = {
        userId: `USR${Date.now().toString().slice(-6)}`,
        firstName,
        lastName,
        mobile: data.mobile || "",
        email: emailLower,
        gender: data.gender || "",
        password: hashPassword(data.password),
        role: userRole,
        referenceId,
        status: "Active",
        profilePhoto: "",
        photo: "",
        createdAt: now,
        updatedAt: now
    };

    const result = await db.collection("users").insertOne(newUser);

    if (userRole === "teacher") {
        await db.collection("teachers").insertOne({
            teacherId: referenceId,
            firstName,
            lastName,
            mobile: data.mobile || "",
            email: emailLower,
            gender: data.gender || "",
            status: "Active",
            profilePhoto: "",
            photo: "",
            createdAt: now,
            updatedAt: now
        });
    } else if (userRole === "student") {
        await db.collection("students").insertOne({
            studentId: referenceId,
            firstName,
            lastName,
            mobile: data.mobile || "",
            email: emailLower,
            gender: data.gender || "",
            status: "Active",
            joiningDate: now,
            profilePhoto: "",
            photo: "",
            createdAt: now,
            updatedAt: now
        });
    }

    res.status(201).json({
        success: true,
        message: "Account created successfully",
        insertedId: result.insertedId,
        referenceId
    });
}

export async function forgotPassword(req, res) {
    const { email } = req.body || {};

    if (!email || !String(email).trim()) {
        return res.status(400).json({ success: false, message: "Email is required" });
    }

    const emailTrimmed = String(email).toLowerCase().trim();
    if (!/^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(emailTrimmed)) {
        return res.status(400).json({ success: false, message: "Enter a valid email address" });
    }

    const db = getDB();
    const user = await db.collection("users").findOne({ email: emailTrimmed });

    if (!user) {
        return res.status(404).json({ success: false, message: "No account found with this email address." });
    }

    if (user.status !== "Active") {
        return res.status(403).json({ success: false, message: "Account is inactive. Please contact Administrator." });
    }

    // Generate a 6-digit verification code
    const resetCode = Math.floor(100000 + Math.random() * 900000).toString();
    const resetExpires = new Date(Date.now() + 15 * 60 * 1000).toISOString(); // 15 mins validity

    await db.collection("users").updateOne(
        { _id: user._id },
        {
            $set: {
                resetPasswordCode: resetCode,
                resetPasswordExpires: resetExpires,
                updatedAt: new Date().toISOString()
            }
        }
    );

    const userName = `${user.firstName || ""} ${user.lastName || ""}`.trim() || user.fullName || "User";
    const userRole = (user.role || "user").toUpperCase();

    res.status(200).json({
        success: true,
        message: "Verification code generated successfully.",
        user: {
            name: userName,
            role: userRole,
            email: user.email
        },
        resetCode
    });
}

export async function resetPassword(req, res) {
    const { email, resetCode, newPassword } = req.body || {};

    if (!email || !resetCode || !newPassword) {
        return res.status(400).json({
            success: false,
            message: "Email, verification code, and new password are required."
        });
    }

    const emailTrimmed = String(email).toLowerCase().trim();
    const codeTrimmed = String(resetCode).trim();
    const passwordTrimmed = String(newPassword).trim();

    if (passwordTrimmed.length < 6) {
        return res.status(400).json({
            success: false,
            message: "New password must be at least 6 characters long."
        });
    }

    const db = getDB();
    const user = await db.collection("users").findOne({ email: emailTrimmed });

    if (!user) {
        return res.status(404).json({ success: false, message: "User account not found." });
    }

    if (!user.resetPasswordCode || user.resetPasswordCode !== codeTrimmed) {
        return res.status(400).json({
            success: false,
            message: "Invalid verification code. Please check and try again."
        });
    }

    if (user.resetPasswordExpires && new Date(user.resetPasswordExpires) < new Date()) {
        return res.status(400).json({
            success: false,
            message: "Verification code has expired. Please request a new code."
        });
    }

    const hashedPassword = hashPassword(passwordTrimmed);
    const now = new Date().toISOString();

    // Update password in users collection and remove one-time reset code
    await db.collection("users").updateOne(
        { _id: user._id },
        {
            $set: {
                password: hashedPassword,
                updatedAt: now
            },
            $unset: {
                resetPasswordCode: "",
                resetPasswordExpires: ""
            }
        }
    );

    // Also update password sync in students / teachers if stored
    if (user.role === "student" && user.referenceId) {
        await db.collection("students").updateMany(
            { $or: [{ studentId: user.referenceId }, { email: emailTrimmed }] },
            { $set: { updatedAt: now } }
        );
    } else if (user.role === "teacher" && user.referenceId) {
        await db.collection("teachers").updateMany(
            { $or: [{ teacherId: user.referenceId }, { email: emailTrimmed }] },
            { $set: { updatedAt: now } }
        );
    }

    res.status(200).json({
        success: true,
        message: "Password reset successfully! You can now log in with your new password."
    });
}
