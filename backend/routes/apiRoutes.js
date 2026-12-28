import {
    login,
    signup,
    requestEmailVerification,
    verifyEmail,
    requestPasswordReset,
    resetPassword
} from "../controllers/authController.js";
import { authenticateRequest } from "../utils/auth.js";
import { runWithTenantContext } from "../config/tenantContext.js";
import {
    registerInstitute,
    listTenants,
    getCurrentTenant,
    updateTenantStatus
} from "../controllers/tenantController.js";
import { getNotifications, markNotificationRead } from "../controllers/notificationController.js";
import { createFeeOrder, verifyFeePayment, cancelFeePayment, razorpayWebhook } from "../controllers/paymentController.js";
import {
    listSubscriptionPlans,
    getTenantEntitlements,
    createSubscription,
    cancelSubscription,
    listLiveSessions,
    createLiveSession,
    createLiveKitToken,
    endLiveKitSession,
    createCloudinarySignature,
    getCloudinaryProfile,
    registerCloudinaryAsset,
    aiAssistant
} from "../controllers/integrationController.js";
import {
    listLearningResource,
    createLearningResource,
    updateLearningResource,
    deleteLearningResource
} from "../controllers/learningController.js";
import { canAccessLearningResource } from "../utils/learningAccess.js";
import { emitEvent } from "../services/socketService.js";
import { checkCreateEntitlement } from "../utils/entitlements.js";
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

function runTenantHandler(req, res, user, handler, ...args) {
    if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
        const segments = req.url.split("?")[0].split("/").filter(Boolean);
        const resource = segments[0] || "unknown";
        res.once("finish", () => {
            if (res.statusCode >= 200 && res.statusCode < 300) {
                emitEvent("tenant:data_changed", {
                    resource,
                    action: req.method.toLowerCase(),
                    resourceId: segments[1] || null,
                    actorId: String(user._id)
                }, { tenantId: user.tenantContext.tenantId });
            }
        });
    }
    return runWithTenantContext(user.tenantContext, () => handler(req, res, ...args));
}

export default async function apiRoutes(req, res) {
    const url = req.url.split("?")[0];
    const method = req.method;

    // ── PUBLIC UNPROTECTED ROUTES ──────────────────────────────────────────
    if (url === "/" && method === "GET") {
        return home(req, res);
    }
    if (url === "/login" && method === "POST") {
        return login(req, res);
    }
    if (url === "/signup" && method === "POST") {
        return signup(req, res);
    }
    if (url === "/institutes/register" && method === "POST") {
        return registerInstitute(req, res);
    }
    if (url === "/auth/email/request-otp" && method === "POST") {
        return requestEmailVerification(req, res);
    }
    if (url === "/auth/email/verify" && method === "POST") {
        return verifyEmail(req, res);
    }
    if (url === "/auth/password/request-reset" && method === "POST") {
        return requestPasswordReset(req, res);
    }
    if (url === "/auth/password/reset" && method === "POST") {
        return resetPassword(req, res);
    }
    if (url === "/payments/razorpay/webhook" && method === "POST") {
        return razorpayWebhook(req, res);
    }

    // ── TENANT AND PLATFORM ROUTES ───────────────────────────────────────
    if (url === "/tenant" && method === "GET") {
        const user = await authenticateRequest(req, res);
        if (!user) return;
        return runTenantHandler(req, res, user, getCurrentTenant, user);
    }

    if (url === "/platform/tenants" && method === "GET") {
        const user = await authenticateRequest(req, res, ["platform_super_admin"]);
        if (!user) return;
        return listTenants(req, res);
    }

    if (url.startsWith("/platform/tenants/") && method === "PATCH") {
        const tenantId = url.split("/")[3];
        const user = await authenticateRequest(req, res, ["platform_super_admin"]);
        if (!user) return;
        return updateTenantStatus(req, res, tenantId);
    }

    if (url === "/notifications" && method === "GET") {
        const user = await authenticateRequest(req, res);
        if (!user) return;
        return runTenantHandler(req, res, user, getNotifications, user);
    }

    if (url.startsWith("/notifications/") && method === "PATCH") {
        const notificationId = url.split("/")[2];
        const user = await authenticateRequest(req, res);
        if (!user) return;
        return runTenantHandler(req, res, user, markNotificationRead, user, notificationId);
    }

    if (url === "/payments/fees/order" && method === "POST") {
        const user = await authenticateRequest(req, res, ["student"]);
        if (!user) return;
        return runTenantHandler(req, res, user, createFeeOrder, user);
    }

    if (url === "/payments/fees/verify" && method === "POST") {
        const user = await authenticateRequest(req, res, ["student"]);
        if (!user) return;
        return runTenantHandler(req, res, user, verifyFeePayment, user);
    }

    if (url === "/payments/fees/cancel" && method === "POST") {
        const user = await authenticateRequest(req, res, ["student"]);
        if (!user) return;
        return runTenantHandler(req, res, user, cancelFeePayment, user);
    }

    if (url === "/subscriptions/plans" && method === "GET") {
        const user = await authenticateRequest(req, res);
        if (!user) return;
        return listSubscriptionPlans(req, res);
    }

    if (url === "/subscriptions/entitlements" && method === "GET") {
        const user = await authenticateRequest(req, res);
        if (!user) return;
        return runTenantHandler(req, res, user, getTenantEntitlements, user);
    }

    if (url === "/subscriptions/create" && method === "POST") {
        const user = await authenticateRequest(req, res, ["institute_owner", "admin"]);
        if (!user) return;
        return runTenantHandler(req, res, user, createSubscription, user);
    }

    if (url === "/subscriptions/cancel" && method === "POST") {
        const user = await authenticateRequest(req, res, ["institute_owner", "admin"]);
        if (!user) return;
        return runTenantHandler(req, res, user, cancelSubscription, user);
    }

    if (url === "/livekit/token" && method === "POST") {
        const user = await authenticateRequest(req, res, ["admin", "institute_owner", "teacher", "student"]);
        if (!user) return;
        return runTenantHandler(req, res, user, createLiveKitToken, user);
    }

    if (url === "/livekit/sessions" && method === "GET") {
        const user = await authenticateRequest(req, res, ["admin", "institute_owner", "teacher", "student"]);
        if (!user) return;
        return runTenantHandler(req, res, user, listLiveSessions, user);
    }

    if (url === "/livekit/sessions" && method === "POST") {
        const user = await authenticateRequest(req, res, ["admin", "institute_owner", "teacher"]);
        if (!user) return;
        return runTenantHandler(req, res, user, createLiveSession, user);
    }

    if (url.startsWith("/livekit/sessions/") && method === "PATCH") {
        const sessionId = url.split("/")[3];
        const user = await authenticateRequest(req, res, ["admin", "institute_owner", "teacher"]);
        if (!user) return;
        return runTenantHandler(req, res, user, endLiveKitSession, user, sessionId);
    }

    if (url === "/storage/cloudinary/signature" && method === "POST") {
        const user = await authenticateRequest(req, res);
        if (!user) return;
        return runTenantHandler(req, res, user, createCloudinarySignature, user);
    }

    if (url === "/storage/cloudinary/profile" && method === "GET") {
        const user = await authenticateRequest(req, res);
        if (!user) return;
        return runTenantHandler(req, res, user, getCloudinaryProfile, user);
    }

    if (url === "/storage/cloudinary/asset" && method === "POST") {
        const user = await authenticateRequest(req, res);
        if (!user) return;
        return runTenantHandler(req, res, user, registerCloudinaryAsset, user);
    }

    if (url === "/ai/chat" && method === "POST") {
        const user = await authenticateRequest(req, res);
        if (!user) return;
        return runTenantHandler(req, res, user, aiAssistant, user);
    }

    // ── PROTECTED API ROUTES ───────────────────────────────────────────────

    // =======================
    // STUDENT ROUTES
    // =======================
    if (url === "/students" && method === "GET") {
        const user = await authenticateRequest(req, res, ["admin", "teacher", "student"]);
        if (!user) return;
        return runTenantHandler(req, res, user, getStudents, user);
    }

    if (url === "/students" && method === "POST") {
        const user = await authenticateRequest(req, res, ["admin"]);
        if (!user) return;
        const entitlement = await checkCreateEntitlement(user, "students");
        if (!entitlement.allowed) {
            res.writeHead(403, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: entitlement.message }));
        }
        return runTenantHandler(req, res, user, addStudent);
    }

    if (url.startsWith("/students/")) {
        const id = url.split("/")[2];
        if (method === "GET") {
            const user = await authenticateRequest(req, res, ["admin", "teacher", "student"]);
            if (!user) return;
            return runTenantHandler(req, res, user, getStudentById, id, user);
        }
        if (method === "PUT") {
            const user = await authenticateRequest(req, res, ["admin", "student"]);
            if (!user) return;
            return runTenantHandler(req, res, user, updateStudent, id, user);
        }
        if (method === "DELETE") {
            const user = await authenticateRequest(req, res, ["admin"]);
            if (!user) return;
            return runTenantHandler(req, res, user, deleteStudent, id);
        }
    }

    // =======================
    // TEACHER ROUTES
    // =======================
    if (url.startsWith("/teachers/profile") && method === "GET") {
        const user = await authenticateRequest(req, res, ["teacher", "admin"]);
        if (!user) return;
        return runTenantHandler(req, res, user, getTeacherProfile);
    }

    if (url === "/teachers" && method === "GET") {
        const user = await authenticateRequest(req, res, ["admin", "teacher"]);
        if (!user) return;
        return runTenantHandler(req, res, user, getTeachers);
    }

    if (url === "/teachers" && method === "POST") {
        const user = await authenticateRequest(req, res, ["admin"]);
        if (!user) return;
        const entitlement = await checkCreateEntitlement(user, "teachers");
        if (!entitlement.allowed) {
            res.writeHead(403, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: entitlement.message }));
        }
        return runTenantHandler(req, res, user, addTeacher);
    }

    if (url.startsWith("/teachers/")) {
        const id = url.split("/")[2];
        if (method === "GET") {
            const user = await authenticateRequest(req, res, ["admin", "teacher"]);
            if (!user) return;
            return runTenantHandler(req, res, user, getTeacherById, id);
        }
        if (method === "PUT") {
            const user = await authenticateRequest(req, res, ["admin", "teacher"]);
            if (!user) return;
            return runTenantHandler(req, res, user, updateTeacher, id);
        }
        if (method === "DELETE") {
            const user = await authenticateRequest(req, res, ["admin"]);
            if (!user) return;
            return runTenantHandler(req, res, user, deleteTeacher, id);
        }
    }

    // =======================
    // COURSE ROUTES
    // =======================
    if (url === "/courses" && method === "GET") {
        const user = await authenticateRequest(req, res, ["admin", "teacher", "student"]);
        if (!user) return;
        return runTenantHandler(req, res, user, getCourses);
    }

    if (url === "/courses" && method === "POST") {
        const user = await authenticateRequest(req, res, ["admin"]);
        if (!user) return;
        return runTenantHandler(req, res, user, addCourse);
    }

    if (url.startsWith("/courses/")) {
        const id = url.split("/")[2];
        if (method === "GET") {
            const user = await authenticateRequest(req, res, ["admin", "teacher", "student"]);
            if (!user) return;
            return runTenantHandler(req, res, user, getCourseById, id);
        }
        if (method === "PUT") {
            const user = await authenticateRequest(req, res, ["admin"]);
            if (!user) return;
            return runTenantHandler(req, res, user, updateCourse, id);
        }
        if (method === "DELETE") {
            const user = await authenticateRequest(req, res, ["admin"]);
            if (!user) return;
            return runTenantHandler(req, res, user, deleteCourse, id);
        }
    }

    // =======================
    // BATCH ROUTES
    // =======================
    if (url === "/batches" && method === "GET") {
        const user = await authenticateRequest(req, res, ["admin", "teacher", "student"]);
        if (!user) return;
        return runTenantHandler(req, res, user, getBatches);
    }

    if (url === "/batches" && method === "POST") {
        const user = await authenticateRequest(req, res, ["admin"]);
        if (!user) return;
        return runTenantHandler(req, res, user, addBatch);
    }

    if (url.startsWith("/batches/")) {
        const id = url.split("/")[2];
        if (method === "GET") {
            const user = await authenticateRequest(req, res, ["admin", "teacher", "student"]);
            if (!user) return;
            return runTenantHandler(req, res, user, getBatchById, id);
        }
        if (method === "PUT") {
            const user = await authenticateRequest(req, res, ["admin"]);
            if (!user) return;
            return runTenantHandler(req, res, user, updateBatch, id);
        }
        if (method === "DELETE") {
            const user = await authenticateRequest(req, res, ["admin"]);
            if (!user) return;
            return runTenantHandler(req, res, user, deleteBatch, id);
        }
    }

    // =======================
    // ATTENDANCE ROUTES
    // =======================
    if (url === "/attendance" && method === "GET") {
        const user = await authenticateRequest(req, res, ["admin", "teacher", "student"]);
        if (!user) return;
        return runTenantHandler(req, res, user, getAttendance, user);
    }
    if (url === "/attendance" && method === "POST") {
        const user = await authenticateRequest(req, res, ["admin", "teacher"]);
        if (!user) return;
        return runTenantHandler(req, res, user, addAttendance);
    }
    if (url.startsWith("/attendance/")) {
        const id = url.split("/")[2];
        if (method === "GET") {
            const user = await authenticateRequest(req, res, ["admin", "teacher", "student"]);
            if (!user) return;
            return runTenantHandler(req, res, user, getAttendanceById, id, user);
        }
        if (method === "PUT") {
            const user = await authenticateRequest(req, res, ["admin", "teacher"]);
            if (!user) return;
            return runTenantHandler(req, res, user, updateAttendance, id);
        }
        if (method === "DELETE") {
            const user = await authenticateRequest(req, res, ["admin", "teacher"]);
            if (!user) return;
            return runTenantHandler(req, res, user, deleteAttendance, id);
        }
    }

    // =======================
    // FEES ROUTES
    // =======================
    if (url === "/fees" && method === "GET") {
        const user = await authenticateRequest(req, res, ["admin", "teacher", "student"]);
        if (!user) return;
        return runTenantHandler(req, res, user, getFees, user);
    }
    if (url === "/fees" && method === "POST") {
        const user = await authenticateRequest(req, res, ["admin"]);
        if (!user) return;
        return runTenantHandler(req, res, user, addFee);
    }
    if (url.startsWith("/fees/")) {
        const id = url.split("/")[2];
        if (method === "GET") {
            const user = await authenticateRequest(req, res, ["admin", "teacher", "student"]);
            if (!user) return;
            return runTenantHandler(req, res, user, getFeeById, id, user);
        }
        if (method === "PUT") {
            const user = await authenticateRequest(req, res, ["admin"]);
            if (!user) return;
            return runTenantHandler(req, res, user, updateFee, id);
        }
        if (method === "DELETE") {
            const user = await authenticateRequest(req, res, ["admin"]);
            if (!user) return;
            return runTenantHandler(req, res, user, deleteFee, id);
        }
    }

    // =======================
    // MATERIALS ROUTES
    // =======================
    if (url === "/materials" && method === "GET") {
        const user = await authenticateRequest(req, res, ["admin", "teacher", "student"]);
        if (!user) return;
        return runTenantHandler(req, res, user, getMaterials, user);
    }
    if (url === "/materials" && method === "POST") {
        const user = await authenticateRequest(req, res, ["admin", "teacher"]);
        if (!user) return;
        return runTenantHandler(req, res, user, addMaterial);
    }
    if (url.startsWith("/materials/")) {
        const id = url.split("/")[2];
        if (method === "GET") {
            const user = await authenticateRequest(req, res, ["admin", "teacher", "student"]);
            if (!user) return;
            return runTenantHandler(req, res, user, getMaterialById, id, user);
        }
        if (method === "DELETE") {
            const user = await authenticateRequest(req, res, ["admin", "teacher"]);
            if (!user) return;
            return runTenantHandler(req, res, user, deleteMaterial, id);
        }
    }

    // =======================
    // NOTICES ROUTES
    // =======================
    if (url === "/notices" && method === "GET") {
        const user = await authenticateRequest(req, res, ["admin", "teacher", "student"]);
        if (!user) return;
        return runTenantHandler(req, res, user, getNotices, user);
    }
    if (url === "/notices" && method === "POST") {
        const user = await authenticateRequest(req, res, ["admin", "teacher"]);
        if (!user) return;
        return runTenantHandler(req, res, user, addNotice);
    }
    if (url.startsWith("/notices/")) {
        const id = url.split("/")[2];
        if (method === "GET") {
            const user = await authenticateRequest(req, res, ["admin", "teacher", "student"]);
            if (!user) return;
            return runTenantHandler(req, res, user, getNoticeById, id, user);
        }
        if (method === "PUT") {
            const user = await authenticateRequest(req, res, ["admin", "teacher"]);
            if (!user) return;
            return runTenantHandler(req, res, user, updateNotice, id);
        }
        if (method === "DELETE") {
            const user = await authenticateRequest(req, res, ["admin", "teacher"]);
            if (!user) return;
            return runTenantHandler(req, res, user, deleteNotice, id);
        }
    }

    // =======================
    // LEARNING MODULES
    // =======================
    if (url.startsWith("/learning/")) {
        const resource = url.split("/")[2];
        const id = url.split("/")[3];
        const user = await authenticateRequest(req, res);
        if (!user) return;
        if (!canAccessLearningResource(user, resource, method)) {
            res.writeHead(403, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Forbidden: learning resource access denied" }));
        }
        if (method === "GET") {
            return runTenantHandler(req, res, user, listLearningResource, resource, id || null, user);
        }
        if (method === "POST") {
            return runTenantHandler(req, res, user, createLearningResource, resource, user);
        }
        if (method === "PUT" && id) {
            return runTenantHandler(req, res, user, updateLearningResource, resource, id, user);
        }
        if (method === "DELETE" && id) {
            return runTenantHandler(req, res, user, deleteLearningResource, resource, id, user);
        }
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
        success: false,
        message: "Route Not Found"
    }));
}