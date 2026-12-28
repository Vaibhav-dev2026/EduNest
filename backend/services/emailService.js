import { getRawDB } from "../config/database.js";

const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";

export async function queueEmail({ tenantId, to, template, subject, params, eventKey }) {
    const db = getRawDB();
    if (!db) throw new Error("Database is unavailable");
    await db.collection("emailOutbox").insertOne({
        tenantId: tenantId || null,
        eventKey,
        to,
        template,
        subject,
        params: params || {},
        status: "queued",
        attempts: 0,
        nextAttemptAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date()
    });
}

export async function processEmailOutbox(limit = 10) {
    const db = getRawDB();
    if (!db) return { processed: 0 };
    const apiKey = process.env.BREVO_API_KEY;
    if (!apiKey) return { processed: 0, disabled: true };

    const now = new Date();
    const items = await db.collection("emailOutbox").find({
        status: { $in: ["queued", "retry"] },
        nextAttemptAt: { $lte: now },
        attempts: { $lt: 5 }
    }).sort({ nextAttemptAt: 1 }).limit(limit).toArray();

    let processed = 0;
    for (const item of items) {
        const senderEmail = process.env.BREVO_SENDER_EMAIL;
        const senderName = process.env.BREVO_SENDER_NAME || "EduNest";
        if (!senderEmail) {
            await db.collection("emailOutbox").updateOne(
                { _id: item._id },
                { $set: { status: "failed", error: "BREVO_SENDER_EMAIL is not configured", updatedAt: new Date() } }
            );
            continue;
        }

        try {
            const response = await fetch(BREVO_API_URL, {
                method: "POST",
                headers: {
                    "api-key": apiKey,
                    "Content-Type": "application/json",
                    "accept": "application/json"
                },
                body: JSON.stringify({
                    sender: { name: senderName, email: senderEmail },
                    to: [{ email: item.to }],
                    subject: item.subject,
                    params: item.params
                })
            });

            if (!response.ok) {
                const providerStatus = response.status;
                const attempts = item.attempts + 1;
                await db.collection("emailOutbox").updateOne(
                    { _id: item._id },
                    {
                        $set: {
                            status: attempts >= 5 ? "failed" : "retry",
                            attempts,
                            nextAttemptAt: new Date(Date.now() + Math.pow(2, attempts) * 60 * 1000),
                            providerStatus,
                            updatedAt: new Date()
                        }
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
                        }
                    }
                );
            }
            processed++;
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
                    }
                }
            );
            processed++;
        }
    }
    return { processed };
}
