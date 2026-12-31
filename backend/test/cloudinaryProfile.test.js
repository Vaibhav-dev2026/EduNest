import test from "node:test";
import assert from "node:assert/strict";
import { isCloudinaryProfileUrl } from "../utils/cloudinaryProfile.js";

const expected = {
    cloudName: "edunestmedia",
    publicId: "edunest/tenants/tenant123/profiles/user456",
    version: "1735500000",
    format: "webp"
};
const validUrl = "https://res.cloudinary.com/edunestmedia/image/upload/v1735500000/edunest/tenants/tenant123/profiles/user456.webp";

test("Cloudinary profile URL must match the configured cloud and signed asset path", () => {
    assert.equal(isCloudinaryProfileUrl(validUrl, expected), true);
    assert.equal(isCloudinaryProfileUrl(validUrl.replace("edunestmedia", "attackercloud"), expected), false);
    assert.equal(isCloudinaryProfileUrl(validUrl.replace("user456.webp", "other-user.webp"), expected), false);
    assert.equal(isCloudinaryProfileUrl(validUrl.replace("/v1735500000/", "/c_fill/v1735500000/"), expected), false);
    assert.equal(isCloudinaryProfileUrl(`${validUrl}?redirect=https://attacker.example`, expected), false);
    assert.equal(isCloudinaryProfileUrl(validUrl.replace("https://", "http://"), expected), false);
});
