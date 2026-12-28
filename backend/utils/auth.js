import crypto from "crypto";
import { ObjectId } from "mongodb";
import { getDB } from "../config/database.js";
import { resolveTenantContext } from "./tenant.js";

const JWT_SECRET = process.env.JWT_SECRET
    || (process.env.NODE_ENV === "production" ? null : "edunest-development-only-secret");

if (process.env.NODE_ENV === "production" && !JWT_SECRET) {
    throw new Error("Set JWT_SECRET in the production environment before starting the backend");
}

function base64UrlEncode(str) {
    return Buffer.from(str)
        .toString("base64")
        .replace(/=/g, "")
        .replace(/\+/g, "-")
        .replace(/\//g, "_");
}

function base64UrlDecode(str) {
    str = str.replace(/-/g, "+").replace(/_/g, "/");
    while (str.length % 4) {
        str += "=";
    }
    return Buffer.from(str, "base64").toString("utf8");
}

export function isRoleAllowed(role, allowedRoles) {
    const effectiveRole = String(role || "").toLowerCase();
    const allowed = allowedRoles.map(value => String(value).toLowerCase());
    return allowed.includes(effectiveRole)
        || (effectiveRole === "institute_owner" && allowed.includes("admin"));
}

/**
 * Generates a signed stateless JWT token containing user details.
 */
export function generateToken(user) {
    const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const payloadData = {
        id: String(user._id || user.id),
        userId: user.userId || "",
        email: (user.email || "").toLowerCase(),
        role: (user.role || "").toLowerCase(),
        referenceId: user.referenceId || "",
        tenantId: user.tenantContext?.tenantId ? String(user.tenantContext.tenantId) : "",
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + (7 * 24 * 60 * 60) // 7 days validity
    };
    const payload = base64UrlEncode(JSON.stringify(payloadData));
    const signature = base64UrlEncode(
        crypto.createHmac("sha256", JWT_SECRET).update(`${header}.${payload}`).digest()
    );
    return `${header}.${payload}.${signature}`;
}

/**
 * Verifies JWT signature and returns payload if valid, or null if invalid/expired.
 */
export function verifyToken(token) {
    if (!token || typeof token !== "string") return null;

    // Also support legacy token format fallback (token_ID_timestamp) for smooth transition
    if (token.startsWith("token_")) {
        const parts = token.split("_");
        if (parts.length >= 2 && parts[1]) {
            return { id: parts[1], isLegacy: true };
        }
    }

    const parts = token.split(".");
    if (parts.length !== 3) return null;

    const [header, payload, signature] = parts;
    const expectedSignature = base64UrlEncode(
        crypto.createHmac("sha256", JWT_SECRET).update(`${header}.${payload}`).digest()
    );

    if (signature !== expectedSignature) return null;

    try {
        const decoded = JSON.parse(base64UrlDecode(payload));
        if (decoded.exp && decoded.exp < Math.floor(Date.now() / 1000)) {
            return null; // Token expired
        }
        return decoded;
    } catch (e) {
        return null;
    }
}

/**
 * Authenticates an incoming request, extracts Bearer token, verifies signature,
 * fetches user from MongoDB, checks status, and validates role permissions.
 *
 * Returns user document if valid, or sends proper HTTP 401/403 JSON response and returns null.
 */
export async function authenticateRequest(req, res, allowedRoles = null) {
    const authHeader = req.headers["authorization"] || req.headers["Authorization"];
    let token = null;

    if (authHeader && typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
        token = authHeader.substring(7).trim();
    } else if (req.url && req.url.includes("token=")) {
        try {
            const urlObj = new URL(req.url, "http://localhost");
            token = urlObj.searchParams.get("token");
        } catch (e) {}
    }

    if (!token) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
            success: false,
            message: "Unauthorized: Missing authentication token"
        }));
        return null;
    }

    const payload = verifyToken(token);
    if (!payload) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
            success: false,
            message: "Unauthorized: Invalid or expired token"
        }));
        return null;
    }

    try {
        const db = getDB();
        let query = {};
        if (payload.id && ObjectId.isValid(payload.id)) {
            query = { _id: new ObjectId(payload.id) };
        } else if (payload.email) {
            query = { email: payload.email.toLowerCase() };
        } else {
            res.writeHead(401, { "Content-Type": "application/json" });
            res.end(JSON.stringify({
                success: false,
                message: "Unauthorized: Invalid token payload"
            }));
            return null;
        }

        const user = await db.collection("users").findOne(query);

        if (!user) {
            res.writeHead(401, { "Content-Type": "application/json" });
            res.end(JSON.stringify({
                success: false,
                message: "Unauthorized: User account not found"
            }));
            return null;
        }

        if (user.status !== "Active") {
            res.writeHead(403, { "Content-Type": "application/json" });
            res.end(JSON.stringify({
                success: false,
                message: "Forbidden: User account is inactive"
            }));
            return null;
        }

        const tenantContext = await resolveTenantContext(user, req);
        if (!tenantContext) {
            res.writeHead(403, {
                "Content-Type": "application/json"
            });
            res.end(JSON.stringify({
                success: false,
                message: "Forbidden: No active institute workspace is available"
            }));
            return null;
        }

        if (allowedRoles && Array.isArray(allowedRoles) && allowedRoles.length > 0) {
            const effectiveRole = tenantContext.isPlatformAdmin
                ? "platform_super_admin"
                : String(tenantContext.role || "").toLowerCase();
            if (!isRoleAllowed(effectiveRole, allowedRoles)) {
                res.writeHead(403, { "Content-Type": "application/json" });
                res.end(JSON.stringify({
                    success: false,
                    message: "Forbidden: Access denied for your institute role"
                }));
                return null;
            }
        }

        user.tenantContext = tenantContext;
        return user;
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
            success: false,
            message: "Database Error during authentication: " + error.message
        }));
        return null;
    }
}
