import { ObjectId } from "mongodb";
import { getRawDB } from "../config/database.js";

const INSTITUTE_ROLES = new Set(["institute_owner", "admin", "teacher", "student"]);

export function normalizeTenantId(value) {
    if (!value) return null;
    if (value instanceof ObjectId) return value;
    if (ObjectId.isValid(String(value))) return new ObjectId(String(value));
    return null;
}

export async function resolveTenantContext(user, req) {
    const db = getRawDB();
    if (!db) return null;

    const role = String(user.role || "").toLowerCase();
    const selectedTenant = req?.headers?.["x-tenant-id"] || null;

    if (role === "platform_super_admin") {
        if (selectedTenant) {
            const tenantId = normalizeTenantId(selectedTenant);
            if (!tenantId) return null;
            const tenant = await db.collection("tenants").findOne({ _id: tenantId });
            return tenant ? {
                tenantId: tenant._id,
                tenant,
                role: "platform_super_admin",
                isPlatformAdmin: true
            } : null;
        }
        return {
            tenantId: null,
            tenant: null,
            role: "platform_super_admin",
            isPlatformAdmin: true
        };
    }

    const memberships = await db.collection("memberships")
        .find({ userId: new ObjectId(String(user._id)), status: "active" })
        .sort({ createdAt: -1 })
        .toArray();

    let membership = null;
    if (selectedTenant) {
        const selectedId = normalizeTenantId(selectedTenant);
        membership = selectedId
            ? memberships.find(item => String(item.tenantId) === String(selectedId))
            : null;
        if (!membership) return null;
    } else {
        membership = memberships.find(item => item.isPrimary) || memberships[0] || null;
    }

    if (!membership) {
        const defaultTenant = await db.collection("tenants").findOne({ slug: "legacy-edunest" })
            || await db.collection("tenants").findOne({ isDefault: true });
        if (!defaultTenant) return null;

        membership = {
            tenantId: defaultTenant._id,
            role: INSTITUTE_ROLES.has(role) ? role : null,
            status: "active",
            legacyFallback: true
        };
    }

    if (!membership.role) return null;

    const tenant = await db.collection("tenants").findOne({ _id: new ObjectId(String(membership.tenantId)) });
    if (!tenant || !["active", "trial"].includes(String(tenant.status).toLowerCase())) return null;

    return {
        tenantId: tenant._id,
        tenant,
        role: membership.role,
        membership,
        isPlatformAdmin: false
    };
}

export function tenantFilter(context, filter = {}) {
    if (!context?.tenantId) return { ...filter };
    return { ...filter, tenantId: context.tenantId };
}
