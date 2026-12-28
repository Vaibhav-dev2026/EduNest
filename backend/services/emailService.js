import crypto from "crypto";
import { getRawDB } from "../config/database.js";

const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";

export async function queueEmail({ tenantId, to, template, subject, params, eventKey }) {
    const db = getRawDB();
    if (!db) throw new Error("Database is unavailable");
    const key = eventKey || crypto.randomUUID();
    await db.collection("emailOutbox").updateOne(
        { eventKey: key },
        {
            $setOnInsert: {
                tenantId: tenantId || null,
                eventKey: key,
                to,
                template,
                subject,
                encryptedParams: encryptParams(params || {}),
                status: "queued",
                attempts: 0,
                nextAttemptAt: new Date(),
                createdAt: new Date(),
                updatedAt: new Date()
            }
        },
        { upsert: true }
    );
}

function encryptionKey() {
    const secret = process.env.EMAIL_ENCRYPTION_KEY
        || process.env.JWT_SECRET
        || (process.env.NODE_ENV === "production" ? null : "edunest-development-only-secret");
    if (!secret) throw new Error("EMAIL_ENCRYPTION_KEY or JWT_SECRET must be configured");
    return crypto.createHash("sha256").update(secret).digest();
}

function encryptParams(params) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
    const ciphertext = Buffer.concat([
        cipher.update(JSON.stringify(params), "utf8"),
        cipher.final()
    ]);
    return {
        iv: iv.toString("base64"),
        tag: cipher.getAuthTag().toString("base64"),
        data: ciphertext.toString("base64")
    };
}

function decryptParams(encrypted) {
    const decipher = crypto.createDecipheriv(
        "aes-256-gcm",
        encryptionKey(),
        Buffer.from(encrypted.iv, "base64")
    );
    decipher.setAuthTag(Buffer.from(encrypted.tag, "base64"));
    const cleartext = Buffer.concat([
        decipher.update(Buffer.from(encrypted.data, "base64")),
        decipher.final()
    ]);
    return JSON.parse(cleartext.toString("utf8"));
}

function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "\"": "&quot;",
        "'": "&#39;"
    })[character]);
}

function createEmailHtml(template, params) {
    const title = template === "otp" ? "Verify your EduNest account" : "EduNest notification";
    let message;
    if (template === "otp") {
        message = `Your one-time code is <strong>${escapeHtml(params.otp)}</strong>. It expires in 10 minutes.`;
    } else if (template === "payment_receipt") {
        message = `<p>We verified your fee payment.</p><dl><dt>Receipt</dt><dd>${escapeHtml(params.receiptNo)}</dd><dt>Payment reference</dt><dd>${escapeHtml(params.paymentId)}</dd><dt>Amount</dt><dd>${escapeHtml(params.currency)} ${escapeHtml(params.amount)}</dd></dl>`;
    } else {
        message = escapeHtml(params.message || "You have a new update from EduNest.");
    }
    return `<main style="font-family:Arial,sans-serif;max-width:560px;margin:32px auto;padding:24px;color:#17233a"><h1>${title}</h1><p>Hello ${escapeHtml(params.name || "there")},</p>${message}<p style="color:#667085">If you did not request this, you can ignore this email.</p></main>`;
}

export async function processEmailOutbox(limit = 10) {
    const db = getRawDB();
    if (!db) return { processed: 0 };
    const apiKey = process.env.BREVO_API_KEY;
    if (!apiKey) return { processed: 0, disabled: true };

    const now = new Date();
    const items = await db.collection("emailOutbox").find({
        attempts: { $lt: 5 },
        $or: [
            { status: { $in: ["queued", "retry"] }, nextAttemptAt: { $lte: now } },
            { status: "processing", lockExpiresAt: { $lte: now } }
        ]
    }).sort({ nextAttemptAt: 1 }).limit(limit).toArray();

    let processed = 0;
    for (const item of items) {
        const claimed = await db.collection("emailOutbox").updateOne(
            { _id: item._id, status: item.status, attempts: item.attempts },
            {
                $set: {
                    status: "processing",
                    lockExpiresAt: new Date(Date.now() + 3 * 60 * 1000),
                    updatedAt: new Date()
                }
            }
        );
        if (!claimed.modifiedCount) continue;

        const senderEmail = process.env.BREVO_SENDER_EMAIL;
        const senderName = process.env.BREVO_SENDER_NAME || "EduNest";
        if (!senderEmail) {
            await db.collection("emailOutbox").updateOne(
                { _id: item._id },
                {
                    $set: {
                        status: "failed",
                        error: "BREVO_SENDER_EMAIL is not configured",
                        updatedAt: new Date()
                    },
                    $unset: { lockExpiresAt: "" }
                }
            );
            continue;
        }

        try {
            const response = await fetch(BREVO_API_URL, {
                method: "POST",
                headers: {
                    "api-key": apiKey,
                    "Content-Type": "application/json",
                    accept: "application/json"
                },
                body: JSON.stringify({
                    sender: { name: senderName, email: senderEmail },
                    to: [{ email: item.to }],
                    subject: item.subject,
                    htmlContent: createEmailHtml(item.template, decryptParams(item.encryptedParams))
                })
            });
            if (!response.ok) {
                const attempts = item.attempts + 1;
                await db.collection("emailOutbox").updateOne(
                    { _id: item._id },
                    {
                        $set: {
                            status: attempts >= 5 ? "failed" : "retry",
                            attempts,
                            nextAttemptAt: new Date(Date.now() + Math.pow(2, attempts) * 60 * 1000),
                            providerStatus: response.status,
                            updatedAt: new Date()
                        },
                        $unset: { lockExpiresAt: "" }
                    }
                );
            } else {
                const provider = await response.json().catch(() => ({}));
                await db.collection("emailOutbox").updateOne(
                    { _id: item._id },
                    {
                        $set: {
                            status: "sent",
                            attempts: item.attempts + 1,
                            providerMessageId: provider.messageId || null,
                            sentAt: new Date(),
                            updatedAt: new Date()
                        },
                        $unset: { lockExpiresAt: "" }
                    }
                );
            }
        } catch (error) {
            const attempts = item.attempts + 1;
            await db.collection("emailOutbox").updateOne(
                { _id: item._id },
                {
                    $set: {
                        status: attempts >= 5 ? "failed" : "retry",
                        attempts,
                        nextAttemptAt: new Date(Date.now() + Math.pow(2, attempts) * 60 * 1000),
                        error: error.message,
                        updatedAt: new Date()
                    },
                    $unset: { lockExpiresAt: "" }
                }
            );
        }
        processed++;
    }
    return { processed };
}
