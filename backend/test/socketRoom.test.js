import test from "node:test";
import assert from "node:assert/strict";
import { selectEventRoom } from "../services/socketService.js";

test("socket event rooms are always tenant-scoped", () => {
    assert.equal(
        selectEventRoom("tenant-a", { role: "Student" }),
        "tenant:tenant-a:role:student"
    );
    assert.equal(
        selectEventRoom("tenant-a", { userId: "user-1" }),
        "tenant:tenant-a:user:user-1"
    );
    assert.equal(
        selectEventRoom("tenant-a"),
        "tenant:tenant-a"
    );
});
