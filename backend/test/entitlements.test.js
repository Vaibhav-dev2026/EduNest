import test from "node:test";
import assert from "node:assert/strict";
import { canCreateWithinEntitlement } from "../utils/entitlements.js";

test("entitlement limits are enforced for inactive plans and reached quotas", () => {
    assert.equal(canCreateWithinEntitlement({ status: "active", limit: 3, usage: 2 }), true);
    assert.equal(canCreateWithinEntitlement({ status: "active", limit: 3, usage: 3 }), false);
    assert.equal(canCreateWithinEntitlement({ status: "cancelled", limit: 3, usage: 0 }), false);
    assert.equal(canCreateWithinEntitlement({ status: "active", limit: false }), false);
    assert.equal(canCreateWithinEntitlement({ status: "active", limit: true }), true);
});
