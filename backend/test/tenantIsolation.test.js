import test from "node:test";
import assert from "node:assert/strict";
import { wrapCollection } from "../config/database.js";
import { runWithTenantContext } from "../config/tenantContext.js";
import { tenantFilter } from "../utils/tenant.js";

function fakeCollection() {
    const calls = [];
    const collection = {};
    for (const method of [
        "find", "findOne", "countDocuments", "insertOne", "insertMany",
        "updateOne", "updateMany", "replaceOne", "deleteOne", "deleteMany",
        "findOneAndUpdate", "findOneAndReplace", "findOneAndDelete", "distinct"
    ]) {
        collection[method] = (...args) => {
            calls.push({ method, args });
            return { method, args };
        };
    }
    return { collection, calls };
}

test("tenant filter cannot be overridden by a supplied tenantId", () => {
    const { collection, calls } = fakeCollection();
    runWithTenantContext({ tenantId: "tenant-a" }, () => {
        wrapCollection(collection).find({ tenantId: "tenant-b", status: "Active" });
    });
    assert.deepEqual(calls[0].args[0], { tenantId: "tenant-a", status: "Active" });
});

test("tenant id is forced on inserts and protected from update payloads", () => {
    const { collection, calls } = fakeCollection();
    runWithTenantContext({ tenantId: "tenant-a" }, () => {
        const scoped = wrapCollection(collection);
        scoped.insertOne({ tenantId: "tenant-b", label: "record" });
        scoped.updateOne(
            { _id: "record-id", tenantId: "tenant-b" },
            { $set: { tenantId: "tenant-b", label: "changed" } }
        );
    });
    assert.deepEqual(calls[0].args[0], { tenantId: "tenant-a", label: "record" });
    assert.deepEqual(calls[1].args[0], { _id: "record-id", tenantId: "tenant-a" });
    assert.deepEqual(calls[1].args[1], { $set: { label: "changed" } });
});

test("tenant id cannot be changed through update paths or rename", () => {
    const { collection, calls } = fakeCollection();
    runWithTenantContext({ tenantId: "tenant-a" }, () => {
        wrapCollection(collection).updateOne({}, {
            $set: { "tenantId.value": "tenant-b", label: "changed" },
            $rename: { label: "tenantId" }
        });
    });
    assert.deepEqual(calls[0].args[1], {
        $set: { label: "changed" },
        $rename: {}
    });
    assert.deepEqual(tenantFilter({ tenantId: "tenant-a" }, { tenantId: "tenant-b" }), {
        tenantId: "tenant-a"
    });
});
