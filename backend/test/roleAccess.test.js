import test from "node:test";
import assert from "node:assert/strict";
import { isRoleAllowed } from "../utils/auth.js";

test("institute owners inherit institute-admin route permissions", () => {
    assert.equal(isRoleAllowed("institute_owner", ["admin"]), true);
    assert.equal(isRoleAllowed("student", ["admin"]), false);
    assert.equal(isRoleAllowed("platform_super_admin", ["admin"]), false);
});
