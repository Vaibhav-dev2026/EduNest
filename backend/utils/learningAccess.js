const TENANT_ADMIN_ROLES = new Set(["admin", "institute_owner"]);
const TEACHER_WRITABLE = new Set([
    "schedules",
    "live-sessions",
    "timetable",
    "assignments",
    "assessments",
    "results",
    "progress"
]);

export function effectiveRole(user) {
    return String(user?.tenantContext?.role || user?.role || "").toLowerCase();
}

export function canAccessLearningResource(user, resource, method) {
    const role = effectiveRole(user);
    if (!user?.tenantContext?.tenantId) return false;

    if (method === "GET") {
        if (["admissions", "enquiries", "guardians"].includes(resource)) {
            return TENANT_ADMIN_ROLES.has(role);
        }
        return ["platform_super_admin", "institute_owner", "admin", "teacher", "student"].includes(role);
    }

    if (TENANT_ADMIN_ROLES.has(role)) return true;
    if (role === "teacher") return TEACHER_WRITABLE.has(resource);
    if (role === "student") return resource === "submissions" && method === "POST";
    return false;
}

export function isTenantAdmin(user) {
    return TENANT_ADMIN_ROLES.has(effectiveRole(user));
}
