import crypto from "crypto";
import { ObjectId } from "mongodb";
import { getDB, getRawDB } from "../config/database.js";
import { isRazorpayConfigured, verifyPaymentSignature, verifyWebhookSignature } from "../services/razorpayService.js";
import { queueEmail } from "../services/emailService.js";

function readBody(req) {
    return new Promise((resolve, reject) => {
        let body = "";
        req.on("data", chunk => {
            body += chunk;
            if (body.length > 1_000_000) reject(new Error("Request body is too large"));
        });
        req.on("end", () => resolve(body));
        req.on("error", reject);
    });
}

export async function createFeeOrder(req, res, user) {
    if (!isRazorpayConfigured()) {
        res.writeHead(503, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ success: false, message: "Razorpay is not configured" }));
    }
    try {
        const body = JSON.parse(await readBody(req));
        const feeId = body.feeId;
        const db = getRawDB();
        const fee = await db.collection("fees").findOne({
            _id: new ObjectId(feeId),
            tenantId: user.tenantContext.tenantId
        });
        if (!fee) {
            res.writeHead(404, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Fee not found" }));
        }
        const paid = Number(fee.paidAmount || 0);
        const total = Number(fee.amount || 0);
        const outstanding = Math.max(0, total - paid);
        if (outstanding <= 0) {
            res.writeHead(409, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Fee is already fully paid" }));
        }

        const receipt = `EDU-${crypto.randomBytes(8).toString("hex")}`;
        const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");
        const response = await fetch("https://api.razorpay.com/v1/orders", {
            method: "POST",
            headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
            body: JSON.stringify({
                amount: Math.round(outstanding * 100),
                currency: fee.currency || "INR",
                receipt,
                notes: {
                    tenantId: String(user.tenantContext.tenantId),
                    feeId: String(fee._id),
                    purpose: "student_fee"
                }
            })
        });
        const order = await response.json();
        if (!response.ok) {
            res.writeHead(502, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Razorpay order creation failed" }));
        }

        await db.collection("paymentAttempts").insertOne({
            tenantId: user.tenantContext.tenantId,
            feeId: fee._id,
            studentId: user.referenceId,
            provider: "razorpay",
            purpose: "student_fee",
            providerOrderId: order.id,
            amount: outstanding,
            currency: fee.currency || "INR",
            status: "created",
            createdAt: new Date(),
            updatedAt: new Date()
        });

        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
            success: true,
            orderId: order.id,
            amount: order.amount,
            currency: order.currency,
            keyId: process.env.RAZORPAY_KEY_ID
        }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function verifyFeePayment(req, res, user) {
    try {
        const body = JSON.parse(await readBody(req));
        if (!verifyPaymentSignature(body.razorpay_order_id, body.razorpay_payment_id, body.razorpay_signature)) {
            res.writeHead(400, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Invalid payment signature" }));
        }

        const db = getRawDB();
        const attempt = await db.collection("paymentAttempts").findOne({
            providerOrderId: body.razorpay_order_id,
            tenantId: user.tenantContext.tenantId,
            purpose: "student_fee"
        });
        if (!attempt) {
            res.writeHead(404, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Payment attempt not found" }));
        }
        if (attempt.status === "captured") {
            res.writeHead(200, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: true, alreadyProcessed: true }));
        }

        await db.collection("paymentAttempts").updateOne(
            { _id: attempt._id },
            {
                $set: {
                    status: "captured",
                    providerPaymentId: body.razorpay_payment_id,
                    capturedAt: new Date(),
                    updatedAt: new Date()
                }
            }
        );
        const fee = await db.collection("fees").findOne({
            _id: attempt.feeId,
            tenantId: user.tenantContext.tenantId
        });
        const paidAmount = Math.min(
            Number(fee?.amount || 0),
            Number(fee?.paidAmount || 0) + Number(attempt.amount || 0)
        );
        await db.collection("fees").updateOne(
            { _id: attempt.feeId, tenantId: user.tenantContext.tenantId },
            {
                $set: {
                    paidAmount,
                    status: paidAmount >= Number(fee?.amount || 0) ? "Paid" : "Partially Paid",
                    paidAt: new Date(),
                    updatedAt: new Date()
                }
            }
        );
        await queueEmail({
            tenantId: user.tenantContext.tenantId,
            to: user.email,
            subject: "EduNest fee payment receipt",
            template: "payment_receipt",
            params: { paymentId: body.razorpay_payment_id, amount: attempt.amount, currency: attempt.currency }
        });

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: true, paymentId: body.razorpay_payment_id }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function razorpayWebhook(req, res) {
    const chunks = [];
    req.on("data", chunk => chunks.push(chunk));
    req.on("end", async () => {
        const rawBody = Buffer.concat(chunks);
        const signature = req.headers["x-razorpay-signature"];
        if (!verifyWebhookSignature(rawBody, signature)) {
            res.writeHead(400, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Invalid webhook signature" }));
        }
        try {
            const event = JSON.parse(rawBody.toString("utf8"));
            const eventId = event?.payload?.payment?.entity?.id
                || event?.payload?.subscription?.entity?.id
                || crypto.randomUUID();
            const db = getRawDB();
            const delivered = await db.collection("webhookDeliveries").findOne({ provider: "razorpay", eventId });
            if (delivered) {
                res.writeHead(200, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({ success: true, duplicate: true }));
            }
            await db.collection("webhookDeliveries").insertOne({
                provider: "razorpay",
                eventId,
                event,
                status: "received",
                receivedAt: new Date()
            });
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: true }));
        } catch (error) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, message: "Invalid webhook payload" }));
        }
    });
}
