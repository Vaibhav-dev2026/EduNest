import { login, signup } from "../controllers/authController.js";
import {
    home,
    getStudents,
    getStudentById,
    addStudent,
    updateStudent,
    deleteStudent,
    getTeachers,
    getTeacherById,
    getTeacherProfile,
    addTeacher,
    updateTeacher,
    deleteTeacher,
    getCourses,
    getCourseById,
    addCourse,
    updateCourse,
    deleteCourse,
    getBatches,
    getBatchById,
    addBatch,
    updateBatch,
    deleteBatch,
    getAttendance,
    getAttendanceById,
    addAttendance,
    updateAttendance,
    deleteAttendance,
    getFees,
    getFeeById,
    addFee,
    updateFee,
    deleteFee,
    getMaterials,
    getMaterialById,
    addMaterial,
    deleteMaterial,
    getNotices,
    getNoticeById,
    addNotice,
    updateNotice,
    deleteNotice
} from "../controllers/apiController.js";

export default async function apiRoutes(req, res) {

    const url = req.url.split("?")[0];

    const method = req.method;

    if (url === "/" && method === "GET") {

        return home(req, res);

    }

    if (url === "/login" && method === "POST") {
        return login(req, res);
    }

    if (url === "/signup" && method === "POST") {
        return signup(req, res);
    }

    if (url === "/students" && method === "GET") {

        return getStudents(req, res);

    }

    if (url === "/students" && method === "POST") {

        return addStudent(req, res);

    }

    if (url.startsWith("/students/")) {

        const id = url.split("/")[2];

        if (method === "GET") {

            return getStudentById(req, res, id);

        }

        if (method === "PUT") {

            return updateStudent(req, res, id);

        }

        if (method === "DELETE") {

            return deleteStudent(req, res, id);

        }

    }

    // =======================
    // TEACHER ROUTES
    // =======================
    if (url === "/teachers" && method === "GET") {
        return getTeachers(req, res);
    }

    if (url === "/teachers" && method === "POST") {
        return addTeacher(req, res);
    }

    // /teachers/profile?referenceId=TCH001&email=... — MUST be before /teachers/:id
    if (url.startsWith("/teachers/profile") && method === "GET") {
        return getTeacherProfile(req, res);
    }

    if (url.startsWith("/teachers/")) {
        const id = url.split("/")[2];

        if (method === "GET") {
            return getTeacherById(req, res, id);
        }

        if (method === "PUT") {
            return updateTeacher(req, res, id);
        }

        if (method === "DELETE") {
            return deleteTeacher(req, res, id);
        }
    }

    // =======================
    // COURSE ROUTES
    // =======================
    if (url === "/courses" && method === "GET") {
        return getCourses(req, res);
    }

    if (url === "/courses" && method === "POST") {
        return addCourse(req, res);
    }

    if (url.startsWith("/courses/")) {
        const id = url.split("/")[2];

        if (method === "GET") {
            return getCourseById(req, res, id);
        }

        if (method === "PUT") {
            return updateCourse(req, res, id);
        }

        if (method === "DELETE") {
            return deleteCourse(req, res, id);
        }
    }

    // =======================
    // BATCH ROUTES
    // =======================
    if (url === "/batches" && method === "GET") {
        return getBatches(req, res);
    }

    if (url === "/batches" && method === "POST") {
        return addBatch(req, res);
    }

    if (url.startsWith("/batches/")) {
        const id = url.split("/")[2];

        if (method === "GET") {
            return getBatchById(req, res, id);
        }

        if (method === "PUT") {
            return updateBatch(req, res, id);
        }

        if (method === "DELETE") {
            return deleteBatch(req, res, id);
        }
    }

    // =======================
    // ATTENDANCE ROUTES
    // =======================
    if (url === "/attendance" && method === "GET") return getAttendance(req, res);
    if (url === "/attendance" && method === "POST") return addAttendance(req, res);
    if (url.startsWith("/attendance/")) {
        const id = url.split("/")[2];
        if (method === "GET") return getAttendanceById(req, res, id);
        if (method === "PUT") return updateAttendance(req, res, id);
        if (method === "DELETE") return deleteAttendance(req, res, id);
    }

    // =======================
    // FEES ROUTES
    // =======================
    if (url === "/fees" && method === "GET") return getFees(req, res);
    if (url === "/fees" && method === "POST") return addFee(req, res);
    if (url.startsWith("/fees/")) {
        const id = url.split("/")[2];
        if (method === "GET") return getFeeById(req, res, id);
        if (method === "PUT") return updateFee(req, res, id);
        if (method === "DELETE") return deleteFee(req, res, id);
    }

    // =======================
    // MATERIALS ROUTES
    // =======================
    if (url === "/materials" && method === "GET") return getMaterials(req, res);
    if (url === "/materials" && method === "POST") return addMaterial(req, res);
    if (url.startsWith("/materials/")) {
        const id = url.split("/")[2];
        if (method === "GET") return getMaterialById(req, res, id);
        if (method === "DELETE") return deleteMaterial(req, res, id);
    }

    // =======================
    // NOTICES ROUTES
    // =======================
    if (url === "/notices" && method === "GET") return getNotices(req, res);
    if (url === "/notices" && method === "POST") return addNotice(req, res);
    if (url.startsWith("/notices/")) {
        const id = url.split("/")[2];
        if (method === "GET") return getNoticeById(req, res, id);
        if (method === "PUT") return updateNotice(req, res, id);
        if (method === "DELETE") return deleteNotice(req, res, id);
    }

    res.writeHead(404, {

        "Content-Type": "application/json"

    });

    res.end(JSON.stringify({

        success: false,

        message: "Route Not Found"

    }));

}