import test from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword, generateOtp, hashOtp } from "../utils/password.js";

test("password hashing verifies the same password", async () => {
    const hash = await hashPassword("A-strong-test-password");
    assert.equal(await verifyPassword("A-strong-test-password", hash), true);
    assert.equal(await verifyPassword("wrong-password", hash), false);
});

test("legacy plain-text passwords remain login-compatible", async () => {
    assert.equal(await verifyPassword("legacy-password", "legacy-password"), true);
    assert.equal(await verifyPassword("wrong-password", "legacy-password"), false);
});

test("OTP is numeric and its hash is stable", () => {
    const otp = generateOtp();
    assert.match(otp, /^\d{6}$/);
    assert.equal(hashOtp(otp), hashOtp(otp));
});
