import test from "node:test";
import assert from "node:assert/strict";
import { isPaymentAttemptOwner } from "../utils/paymentOwnership.js";

test("payment attempt is bound to the creating user", () => {
    const attempt = { userId: "user-1", studentId: "student-1" };

    assert.equal(isPaymentAttemptOwner(attempt, { _id: "user-1", referenceId: "student-1" }), true);
    assert.equal(isPaymentAttemptOwner(attempt, { _id: "user-2", referenceId: "student-1" }), false);
});

test("legacy payment attempts require a matching student identity", () => {
    assert.equal(
        isPaymentAttemptOwner({ studentId: "student-1" }, { _id: "user-1", referenceId: "student-1" }),
        true
    );
    assert.equal(
        isPaymentAttemptOwner({ studentId: "student-2" }, { _id: "user-1", referenceId: "student-1" }),
        false
    );
    assert.equal(
        isPaymentAttemptOwner({ studentEmail: "student@example.test" }, { email: "student@example.test" }),
        true
    );
    assert.equal(isPaymentAttemptOwner({}, { _id: "user-1" }), false);
});
