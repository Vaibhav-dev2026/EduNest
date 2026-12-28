import test from "node:test";
import assert from "node:assert/strict";
import { canAccessLearningResource, effectiveRole } from "../utils/learningAccess.js";

const user = role => ({
    _id: "user-1",
    role,
    tenantContext: { tenantId: "tenant-1", role }
});

test("learning mutations are limited by role and resource", () => {
    assert.equal(canAccessLearningResource(user("student"), "submissions", "POST"), true);
    assert.equal(canAccessLearningResource(user("student"), "assignments", "POST"), false);
    assert.equal(canAccessLearningResource(user("teacher"), "assignments", "POST"), true);
    assert.equal(canAccessLearningResource(user("teacher"), "enquiries", "DELETE"), false);
    assert.equal(canAccessLearningResource(user("admin"), "guardians", "DELETE"), true);
});

test("sensitive learning records are not readable by students and tenant context is mandatory", () => {
    assert.equal(canAccessLearningResource(user("student"), "admissions", "GET"), false);
    assert.equal(canAccessLearningResource(user("student"), "assignments", "GET"), true);
    assert.equal(canAccessLearningResource({ role: "admin" }, "assignments", "GET"), false);
    assert.equal(effectiveRole(user("student")), "student");
});
