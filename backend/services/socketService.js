import { Server } from "socket.io";
import { ObjectId } from "mongodb";
import { getRawDB } from "../config/database.js";
import { getTenantContext } from "../config/tenantContext.js";
import { resolveTenantContext } from "../utils/tenant.js";
import { verifyToken } from "../utils/auth.js";

let io = null;

function configuredOrigins() {
    return (process.env.CORS_ORIGINS || "http://localhost:3000,https://edunest-xi.vercel.app")
        .split(",")
        .map(origin => origin.trim())
        .filter(Boolean);
}

function room(tenantId, kind, value) {
    return `tenant:${tenantId}:${kind}:${String(value)}`;
}

export function selectEventRoom(tenantId, options = {}) {
    if (options.userId) return room(tenantId, "user", options.userId);
    if (options.role) return room(tenantId, "role", String(options.role).toLowerCase());
    if (options.batchId) return room(tenantId, "batch", options.batchId);
    if (options.courseId) return room(tenantId, "course", options.courseId);
    if (options.refId) return room(tenantId, options.refType === "teacher" ? "teacher" : "student", options.refId);
    return `tenant:${String(tenantId)}`;
}

export function initSocket(server) {
    io = new Server(server, {
        cors: {
            origin: configuredOrigins(),
            methods: ["GET", "POST"],
            credentials: true
        },
        transports: ["websocket", "polling"],
        pingTimeout: 30000,
        pingInterval: 25000
    });

    io.use(async (socket, next) => {
        try {
            const token = socket.handshake.auth?.token
                || socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, "");
            const payload = verifyToken(token);
            if (!payload || payload.isLegacy || !payload.id || !payload.tenantId
                || !ObjectId.isValid(payload.id)) {
                return next(new Error("Unauthorized"));
            }

            const db = getRawDB();
            const user = await db.collection("users").findOne({
                _id: new ObjectId(payload.id),
                status: "Active"
            });
            if (!user) return next(new Error("Unauthorized"));

            const tenantContext = await resolveTenantContext(user, {
                headers: { "x-tenant-id": payload.tenantId }
            });
            if (!tenantContext?.tenantId) return next(new Error("Unauthorized"));

            const role = String(tenantContext.role || "").toLowerCase();
            const data = {
                id: String(user._id),
                role,
                tenantId: String(tenantContext.tenantId),
                referenceId: String(user.referenceId || "")
            };
            const identityQuery = user.referenceId
                ? { tenantId: tenantContext.tenantId, $or: [{ studentId: user.referenceId }, { teacherId: user.referenceId }] }
                : { tenantId: tenantContext.tenantId, email: String(user.email || "").toLowerCase() };

            if (role === "student") {
                const student = await db.collection("students").findOne({
                    tenantId: tenantContext.tenantId,
                    $or: [
                        ...(user.referenceId ? [{ studentId: user.referenceId }] : []),
                        ...(user.email ? [{ email: String(user.email).toLowerCase() }] : [])
                    ]
                });
                data.studentId = student?.studentId || user.referenceId || "";
                data.batchId = student?.batchId ? String(student.batchId) : "";
                data.courseId = student?.courseId ? String(student.courseId) : "";
            } else if (role === "teacher") {
                const teacher = await db.collection("teachers").findOne(identityQuery);
                data.teacherId = teacher?.teacherId || user.referenceId || "";
                data.batchId = teacher?.batchId ? String(teacher.batchId) : "";
                data.courseId = teacher?.courseId ? String(teacher.courseId) : "";
            }
            socket.data.user = data;
            return next();
        } catch (error) {
            console.error("Socket authentication failed:", error.message);
            return next(new Error("Unauthorized"));
        }
    });

    io.on("connection", socket => {
        const user = socket.data.user;
        socket.join(`tenant:${user.tenantId}`);
        socket.join(room(user.tenantId, "user", user.id));
        socket.join(room(user.tenantId, "role", user.role));
        if (user.batchId) socket.join(room(user.tenantId, "batch", user.batchId));
        if (user.courseId) socket.join(room(user.tenantId, "course", user.courseId));
        if (user.studentId) socket.join(room(user.tenantId, "student", user.studentId));
        if (user.teacherId) socket.join(room(user.tenantId, "teacher", user.teacherId));
    });

    return io;
}

export function getIO() {
    return io;
}

export function emitEvent(event, data = {}, options = {}) {
    if (!io) return false;
    const context = getTenantContext();
    const tenantId = options.tenantId || context?.tenantId;
    if (!tenantId) return false;

    io.to(selectEventRoom(tenantId, options)).emit(event, {
        ...data,
        event,
        tenantId: String(tenantId),
        timestamp: Date.now()
    });
    return true;
}
