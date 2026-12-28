import test from "node:test";
import assert from "node:assert/strict";
import { getAIConfig } from "../services/aiProvider.js";

test("AI stays disabled without a configured provider key", () => {
    assert.equal(getAIConfig({}), null);
});

test("AI requires an explicit endpoint/model and secure remote endpoint", () => {
    assert.throws(() => getAIConfig({ AI_API_KEY: "configured" }), /AI_API_URL and AI_MODEL/);
    assert.throws(() => getAIConfig({
        AI_API_KEY: "configured",
        AI_API_URL: "http://provider.example/api",
        AI_MODEL: "model"
    }), /must use HTTPS/);
    assert.equal(getAIConfig({
        AI_API_KEY: "configured",
        AI_API_URL: "http://localhost:9000/v1/chat/completions",
        AI_MODEL: "local-model"
    }).model, "local-model");
});
