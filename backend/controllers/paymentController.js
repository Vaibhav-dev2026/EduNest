import crypto from "crypto";
import { ObjectId } from "mongodb";
import { getDB, getRawDB } from "../config/database.js";
import { isRazorpayConfigured, verifyPaymentSignature, verifyWebhookSignature } from "../services/razorpayService.js";
import { queueEmail } from "../services/emailService.js";
import { isPaymentAttemptOwner } from "../utils/paymentOwnership.js";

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
        if (!ObjectId.isValid(feeId)) {
            res.writeHead(400, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Invalid fee identifier" }));
        }
        const db = getRawDB();
        const fee = await db.collection("fees").findOne({
            _id: new ObjectId(feeId),
            tenantId: user.tenantContext.tenantId
        });
        if (!fee) {
            res.writeHead(404, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Fee not found" }));
        }
        const student = await db.collection("students").findOne({
            tenantId: user.tenantContext.tenantId,
            $or: [
                { studentId: user.referenceId },
                { email: String(user.email || "").toLowerCase() }
            ]
        });
        const studentIds = [user.referenceId, student?._id ? String(student._id) : null]
            .filter(Boolean)
            .map(String);
        const ownsFee = Boolean(student) && (
            studentIds.includes(String(fee.studentId))
            || String(fee.studentEmail || "").toLowerCase() === String(user.email || "").toLowerCase()
        );
        if (!ownsFee) {
            res.writeHead(403, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Fee does not belong to this student" }));
        }

        const pendingAttempt = await db.collection("paymentAttempts").findOne({
            tenantId: user.tenantContext.tenantId,
            feeId: fee._id,
            status: { $in: ["created", "authorized"] }
        });
        if (pendingAttempt) {
            res.writeHead(409, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "A payment attempt is already pending for this fee" }));
        }

        const paid = Number(fee.paidFee ?? fee.paidAmount ?? fee.paid ?? 0);
        const total = Number(fee.totalFee ?? fee.totalFees ?? fee.total ?? fee.amount ?? 0);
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
            studentId: student.studentId || user.referenceId || String(student._id),
            studentEmail: String(user.email || "").toLowerCase(),
            userId: String(user._id),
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
        if (!isPaymentAttemptOwner(attempt, user)) {
            res.writeHead(404, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Payment attempt not found" }));
        }
        const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");
        const providerResponse = await fetch(
            `https://api.razorpay.com/v1/payments/${encodeURIComponent(body.razorpay_payment_id)}`,
            { headers: { Authorization: `Basic ${auth}` } }
        );
        if (!providerResponse.ok) {
            res.writeHead(502, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Unable to verify payment status with Razorpay" }));
        }
        const providerPayment = await providerResponse.json();
        if (providerPayment.order_id !== attempt.providerOrderId
            || providerPayment.status !== "captured"
            || Number(providerPayment.amount) !== Math.round(Number(attempt.amount) * 100)) {
            res.writeHead(409, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Razorpay has not confirmed the expected captured payment" }));
        }
        if (attempt.status === "captured") {
            res.writeHead(200, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: true, alreadyProcessed: true }));
        }

        const claim = await db.collection("paymentAttempts").updateOne(
            { _id: attempt._id, status: { $in: ["created", "authorized"] } },
            {
                $set: {
                    status: "captured",
                    providerPaymentId: body.razorpay_payment_id,
                    capturedAt: new Date(),
                    updatedAt: new Date()
                }
            }
        );
        if (!claim.modifiedCount) {
            res.writeHead(200, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: true, alreadyProcessed: true }));
        }
        const fee = await db.collection("fees").findOne({
            _id: attempt.feeId,
            tenantId: user.tenantContext.tenantId
        });
        const totalAmount = Number(fee?.totalFee ?? fee?.totalFees ?? fee?.total ?? fee?.amount ?? 0);
        const existingPaid = Number(fee?.paidFee ?? fee?.paidAmount ?? fee?.paid ?? 0);
        const paidAmount = Math.min(totalAmount, existingPaid + Number(attempt.amount || 0));
        const feeStatus = paidAmount >= totalAmount ? "Paid" : paidAmount > 0 ? "Partial" : "Pending";
        await db.collection("fees").updateOne(
            { _id: attempt.feeId, tenantId: user.tenantContext.tenantId },
            {
                $set: {
                    ...(fee?.paidFee !== undefined ? { paidFee: paidAmount } : { paidAmount }),
                    ...(fee?.pendingAmount !== undefined ? { pendingAmount: Math.max(0, totalAmount - paidAmount) } : {}),
                    dueFee: Math.max(0, totalAmount - paidAmount),
                    status: feeStatus,
                    paidAt: new Date(),
                    updatedAt: new Date()
                }
            }
        );
        await db.collection("payments").updateOne(
            { providerPaymentId: body.razorpay_payment_id },
            {
                $setOnInsert: {
                    tenantId: user.tenantContext.tenantId,
                    feeId: attempt.feeId,
                    studentId: attempt.studentId,
                    provider: "razorpay",
                    providerOrderId: attempt.providerOrderId,
                    providerPaymentId: body.razorpay_payment_id,
                    amount: attempt.amount,
                    currency: attempt.currency,
                    status: "captured",
                    createdAt: new Date()
                }
            },
            { upsert: true }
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
