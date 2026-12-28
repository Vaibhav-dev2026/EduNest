import test from "node:test";
import assert from "node:assert/strict";
import {
    cancelSubscription,
    createCloudinarySignature,
    createLiveKitToken
} from "../controllers/integrationController.js";

function createResponse() {
    return {
        statusCode: 0,
        writeHead(statusCode) {
            this.statusCode = statusCode;
        },
        end(body) {
            this.body = JSON.parse(body);
        }
    };
}

async function withoutProviderVariables(names, operation) {
    const previous = new Map(names.map(name => [name, process.env[name]]));
    for (const name of names) delete process.env[name];
    try {
        await operation();
    } finally {
        for (const [name, value] of previous) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    }
}

test("provider routes fail clearly when optional integrations are not configured", async () => {
    await withoutProviderVariables([
        "RAZORPAY_KEY_ID",
        "RAZORPAY_KEY_SECRET",
        "LIVEKIT_API_KEY",
        "LIVEKIT_API_SECRET",
        "LIVEKIT_URL",
        "CLOUDINARY_CLOUD_NAME",
        "CLOUDINARY_API_KEY",
        "CLOUDINARY_API_SECRET"
    ], async () => {
        const razorpayResponse = createResponse();
        await cancelSubscription(null, razorpayResponse, {});
        assert.equal(razorpayResponse.statusCode, 503);
        assert.match(razorpayResponse.body.message, /Razorpay is not configured/);

        const liveKitResponse = createResponse();
        await createLiveKitToken(null, liveKitResponse, {});
        assert.equal(liveKitResponse.statusCode, 503);
        assert.match(liveKitResponse.body.message, /LiveKit is not configured/);

        const cloudinaryResponse = createResponse();
        await createCloudinarySignature(null, cloudinaryResponse, {});
        assert.equal(cloudinaryResponse.statusCode, 503);
        assert.match(cloudinaryResponse.body.message, /Cloudinary is not configured/);
    });
});
