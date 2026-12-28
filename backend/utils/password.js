import crypto from "crypto";
import { promisify } from "util";

const scrypt = promisify(crypto.scrypt);

export async function hashPassword(password, { minimumLength = 8 } = {}) {
    if (typeof password !== "string" || password.length < minimumLength) {
        throw new Error("Password must be at least 8 characters");
    }
    const salt = crypto.randomBytes(16).toString("hex");
    const derived = await scrypt(password, salt, 64);
    return `scrypt$${salt}$${derived.toString("hex")}`;
}

export async function verifyPassword(password, stored) {
    if (typeof stored !== "string") return false;
    if (!stored.startsWith("scrypt$")) {
        if (typeof password !== "string") return false;
        const actual = crypto.createHash("sha256").update(password).digest();
        const expected = crypto.createHash("sha256").update(stored).digest();
        return crypto.timingSafeEqual(actual, expected);
    }

    const parts = stored.split("$");
    if (parts.length !== 3) return false;
    const salt = parts[1];
    const expected = Buffer.from(parts[2], "hex");
    if (!salt || expected.length !== 64) return false;
    const actual = await scrypt(password, salt, 64);
    return crypto.timingSafeEqual(actual, expected);
}

export function hashOtp(otp) {
    return crypto.createHash("sha256").update(String(otp)).digest("hex");
}

export function generateOtp() {
    return String(crypto.randomInt(100000, 1000000));
}
