import test from "node:test";
import assert from "node:assert/strict";
import { tenantContext, runWithTenantContext, getTenantContext } from "../config/tenantContext.js";
import { tenantFilter } from "../utils/tenant.js";

test("tenant context is isolated during async execution", () => {
    runWithTenantContext({ tenantId: "tenant-a" }, () => {
        assert.equal(getTenantContext().tenantId, "tenant-a");
    });
    assert.equal(getTenantContext(), null);
});

test("tenant filter always preserves caller filters", () => {
    const context = { tenantId: "tenant-a" };
    assert.deepEqual(tenantFilter(context, { status: "Active" }), {
        tenantId: "tenant-a",
        status: "Active"
    });
});
