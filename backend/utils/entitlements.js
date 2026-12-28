import { getRawDB } from "../config/database.js";

const TRIAL_ENTITLEMENTS = {
    students: 100,
    teachers: 20,
    storageMb: 500,
    liveClasses: true
};

export function canCreateWithinEntitlement({ status, limit, usage = 0 }) {
    if (!["trial", "active", "past_due"].includes(String(status || "").toLowerCase())) return false;
    if (limit === true) return true;
    if (limit === false || limit === null || limit === undefined) return false;
    const numericLimit = Number(limit);
    return Number.isFinite(numericLimit) && numericLimit >= 0 && usage < numericLimit;
}

export async function checkCreateEntitlement(user, feature) {
    const db = getRawDB();
    const tenantId = user?.tenantContext?.tenantId;
    if (!tenantId) return { allowed: false, message: "An active institute workspace is required" };
    const tenant = await db.collection("tenants").findOne({ _id: tenantId });
    if (!tenant) return { allowed: false, message: "Institute workspace not found" };
    const subscription = tenant.subscription || { planCode: "trial", status: "trial" };
    const plan = await db.collection("subscriptionPlans").findOne({ code: subscription.planCode });
    const entitlements = plan?.entitlements || TRIAL_ENTITLEMENTS;
    const countCollections = { students: "students", teachers: "teachers" };
    let usage = 0;
    if (countCollections[feature]) {
        usage = await db.collection(countCollections[feature]).countDocuments({
            tenantId,
            status: { $ne: "Deleted" }
        });
    }
    const limit = entitlements[feature];
    if (!canCreateWithinEntitlement({ status: subscription.status, limit, usage })) {
        return {
            allowed: false,
            message: feature === "students" || feature === "teachers"
                ? `This institute has reached its ${feature} plan limit`
                : `The current plan does not include ${feature}`
        };
    }
    return { allowed: true };
}
