import crypto from "crypto";
import { ObjectId } from "mongodb";
import { getRawDB } from "../config/database.js";
import { isRazorpayConfigured, verifyPaymentSignature, verifyWebhookSignature } from "../services/razorpayService.js";
import { queueEmail } from "../services/emailService.js";
import { isPaymentAttemptOwner } from "../utils/paymentOwnership.js";
import { emitEvent } from "../services/socketService.js";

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

function readRawBody(req, maxBytes = 1_000_000) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let length = 0;
        req.on("data", chunk => {
            length += chunk.length;
            if (length > maxBytes) {
                reject(new Error("Webhook body is too large"));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on("end", () => resolve(Buffer.concat(chunks)));
        req.on("error", reject);
    });
}

export async function createFeeOrder(req, res, user) {
    if (!isRazorpayConfigured()) {
        res.writeHead(503, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ success: false, message: "Razorpay is not configured" }));
    }
    let lockId = null;
    let lockFeeId = null;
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
        const studentIds = [user.referenceId, student?.studentId, student?._id ? String(student._id) : null]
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

        const currency = String(fee.currency || "INR").toUpperCase();
        if (currency !== "INR") {
            res.writeHead(400, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "This payment account only supports INR fee collection" }));
        }
        const paid = Number(fee.paidFee ?? fee.paidAmount ?? fee.paid ?? 0);
        const total = Number(fee.totalFee ?? fee.totalFees ?? fee.total ?? fee.amount ?? 0);
        const outstanding = Math.max(0, total - paid);
        if (outstanding <= 0) {
            res.writeHead(409, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Fee is already fully paid" }));
        }
        const requestedAmount = body.amount === undefined ? outstanding : Number(body.amount);
        const amount = Math.round(requestedAmount * 100) / 100;
        if (!Number.isFinite(amount) || amount <= 0 || amount > outstanding
            || Math.abs(amount - requestedAmount) > 0.000001) {
            res.writeHead(400, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Enter a valid payment amount within the outstanding balance" }));
        }

        lockId = crypto.randomUUID();
        lockFeeId = fee._id;
        try {
            await db.collection("feePaymentLocks").updateOne(
                {
                    tenantId: user.tenantContext.tenantId,
                    feeId: fee._id,
                    $or: [
                        { status: { $ne: "active" } },
                        { lockExpiresAt: { $lte: new Date() } }
                    ]
                },
                {
                    $set: {
                        tenantId: user.tenantContext.tenantId,
                        feeId: fee._id,
                        lockId,
                        status: "active",
                        lockExpiresAt: new Date(Date.now() + 20 * 60 * 1000),
                        updatedAt: new Date()
                    },
                    $setOnInsert: { createdAt: new Date() }
                },
                { upsert: true }
            );
        } catch (error) {
            if (error.code === 11000) {
                res.writeHead(409, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({ success: false, message: "A fee payment checkout is already open for this record" }));
            }
            throw error;
        }

        const receipt = `EDU-${crypto.randomBytes(8).toString("hex")}`;
        const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");
        const response = await fetch("https://api.razorpay.com/v1/orders", {
            method: "POST",
            headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
            body: JSON.stringify({
                amount: Math.round(amount * 100),
                currency,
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
            await db.collection("feePaymentLocks").updateOne(
                { tenantId: user.tenantContext.tenantId, feeId: fee._id, lockId },
                { $set: { status: "released", releasedAt: new Date(), updatedAt: new Date() } }
            );
            res.writeHead(502, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Razorpay order creation failed" }));
        }
        if (!order.id || Number(order.amount) !== Math.round(amount * 100) || order.currency !== currency) {
            await db.collection("feePaymentLocks").updateOne(
                { tenantId: user.tenantContext.tenantId, feeId: fee._id, lockId },
                { $set: { status: "released", releasedAt: new Date(), updatedAt: new Date() } }
            );
            res.writeHead(502, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Razorpay returned an unexpected order" }));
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
            lockId,
            amount,
            currency,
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
        if (lockId && lockFeeId) {
            await getRawDB().collection("feePaymentLocks").updateOne(
                { tenantId: user.tenantContext.tenantId, feeId: lockFeeId, lockId },
                { $set: { status: "released", releasedAt: new Date(), updatedAt: new Date() } }
            );
        }
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function cancelFeePayment(req, res, user) {
    try {
        const body = JSON.parse(await readBody(req));
        const orderId = String(body.orderId || "");
        const db = getRawDB();
        const attempt = await db.collection("paymentAttempts").findOne({
            providerOrderId: orderId,
            tenantId: user.tenantContext.tenantId,
            purpose: "student_fee"
        });
        if (!attempt || !isPaymentAttemptOwner(attempt, user)) {
            res.writeHead(404, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Payment attempt not found" }));
        }
        if (attempt.status === "captured") {
            res.writeHead(409, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "A captured payment cannot be cancelled" }));
        }
        await db.collection("paymentAttempts").updateOne(
            { _id: attempt._id, status: { $in: ["created", "authorized"] } },
            { $set: { status: "cancelled", cancelledAt: new Date(), updatedAt: new Date() } }
        );
        await db.collection("feePaymentLocks").updateOne(
            { tenantId: user.tenantContext.tenantId, feeId: attempt.feeId, lockId: attempt.lockId },
            { $set: { status: "released", releasedAt: new Date(), updatedAt: new Date() } }
        );
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: true, status: "cancelled" }));
    } catch (error) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

async function applyCapturedPayment(db, attempt, providerPayment, tenantId) {
    if (providerPayment.order_id !== attempt.providerOrderId
        || providerPayment.status !== "captured"
        || Number(providerPayment.amount) !== Math.round(Number(attempt.amount) * 100)) {
        throw new Error("Razorpay has not confirmed the expected captured payment");
    }
    const fee = await db.collection("fees").findOne({
        _id: attempt.feeId,
        tenantId
    });
    if (!fee) throw new Error("The associated fee record no longer exists");
    const totalAmount = Number(fee.totalFee ?? fee.totalFees ?? fee.total ?? fee.amount ?? 0);
    const paidField = fee.paidFee !== undefined ? "paidFee" : fee.paidAmount !== undefined ? "paidAmount" : "paid";
    const paymentAmount = Number(attempt.amount || 0);
    if (!Number.isFinite(totalAmount) || totalAmount <= 0
        || !Number.isFinite(paymentAmount) || paymentAmount <= 0) {
        throw new Error("Payment or fee amount is invalid");
    }
    let updatedFee = fee;
    if (!(fee.appliedPaymentIds || []).includes(providerPayment.id)) {
        const existingPaid = Number(fee[paidField] || 0);
        const outstanding = Math.max(0, totalAmount - existingPaid);
        if (paymentAmount > outstanding) {
            await db.collection("payments").updateOne(
                { providerPaymentId: providerPayment.id },
                {
                    $setOnInsert: {
                        tenantId,
                        feeId: attempt.feeId,
                        studentId: attempt.studentId,
                        provider: "razorpay",
                        providerOrderId: attempt.providerOrderId,
                        providerPaymentId: providerPayment.id,
                        amount: paymentAmount,
                        currency: attempt.currency,
                        status: "review_required",
                        reviewReason: "Captured amount exceeds current outstanding fee",
                        createdAt: new Date()
                    }
                },
                { upsert: true }
            );
            throw new Error("Captured payment exceeds the outstanding fee and requires reconciliation");
        }
        const paidAmount = existingPaid + paymentAmount;
        const feeStatus = paidAmount >= totalAmount ? "Paid" : paidAmount > 0 ? "Partial" : "Pending";
        const amountFilter = fee[paidField] === undefined
            ? { [paidField]: { $exists: false } }
            : { [paidField]: fee[paidField] };
        const applied = await db.collection("fees").updateOne(
            {
                _id: attempt.feeId,
                tenantId,
                appliedPaymentIds: { $ne: providerPayment.id },
                ...amountFilter
            },
            {
                $set: {
                    [paidField]: paidAmount,
                    ...(fee.pendingAmount !== undefined ? { pendingAmount: Math.max(0, totalAmount - paidAmount) } : {}),
                    dueFee: Math.max(0, totalAmount - paidAmount),
                    status: feeStatus,
                    paidAt: new Date(),
                    updatedAt: new Date()
                },
                $addToSet: { appliedPaymentIds: providerPayment.id }
            }
        );
        updatedFee = await db.collection("fees").findOne({ _id: attempt.feeId, tenantId });
        if (!applied.modifiedCount && !(updatedFee?.appliedPaymentIds || []).includes(providerPayment.id)) {
            throw new Error("Fee balance changed concurrently; payment requires reconciliation");
        }
    }

    const existingPayment = await db.collection("payments").findOne({
        providerPaymentId: providerPayment.id,
        tenantId
    });
    const receiptNo = existingPayment?.receiptNo
        || `EDU-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
    await db.collection("payments").updateOne(
        { providerPaymentId: providerPayment.id, tenantId },
        {
            $setOnInsert: {
                tenantId,
                feeId: attempt.feeId,
                studentId: attempt.studentId,
                provider: "razorpay",
                providerOrderId: attempt.providerOrderId,
                providerPaymentId: providerPayment.id,
                amount: paymentAmount,
                currency: attempt.currency,
                status: "captured",
                receiptNo,
                capturedAt: new Date(),
                createdAt: new Date()
            }
        },
        { upsert: true }
    );
    await db.collection("paymentAttempts").updateOne(
        { _id: attempt._id, tenantId },
        {
            $set: {
                status: "captured",
                providerPaymentId: providerPayment.id,
                capturedAt: attempt.capturedAt || new Date(),
                updatedAt: new Date()
            }
        }
    );
    await db.collection("feePaymentLocks").updateOne(
        { tenantId, feeId: attempt.feeId, lockId: attempt.lockId },
        { $set: { status: "released", releasedAt: new Date(), updatedAt: new Date() } }
    );
    if (attempt.studentEmail) {
        await queueEmail({
            tenantId,
            to: attempt.studentEmail,
            subject: "EduNest fee payment receipt",
            template: "payment_receipt",
            eventKey: `fee-payment-receipt:${providerPayment.id}`,
            params: {
                paymentId: providerPayment.id,
                amount: attempt.amount,
                currency: attempt.currency,
                receiptNo
            }
        });
    }
    if (!existingPayment) {
        await db.collection("auditLogs").insertOne({
            event: "payment.captured",
            tenantId,
            actorUserId: attempt.userId || null,
            resourceId: providerPayment.id,
            result: "success",
            metadata: { feeId: String(attempt.feeId), amount: paymentAmount, currency: attempt.currency },
            createdAt: new Date()
        });
        emitEvent("payment:captured", { feeId: String(attempt.feeId), paymentId: providerPayment.id }, {
            tenantId,
            role: "admin"
        });
        emitEvent("payment:captured", { feeId: String(attempt.feeId), paymentId: providerPayment.id }, {
            tenantId,
            refId: attempt.studentId
        });
    }
    return { alreadyProcessed: Boolean(existingPayment), paid: Number(updatedFee?.[paidField] || 0) };
}

async function applyProcessedRefund(db, refund, tenantId) {
    if (!refund?.id || !refund.payment_id || refund.status !== "processed") return;
    const payment = await db.collection("payments").findOne({
        providerPaymentId: refund.payment_id,
        tenantId
    });
    if (!payment || !ObjectId.isValid(String(payment.feeId))) return;
    const fee = await db.collection("fees").findOne({
        _id: new ObjectId(String(payment.feeId)),
        tenantId
    });
    if (!fee) throw new Error("Refund fee record was not found");
    const amount = Number(refund.amount) / 100;
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("Refund amount is invalid");

    const paidField = fee.paidFee !== undefined ? "paidFee" : fee.paidAmount !== undefined ? "paidAmount" : "paid";
    const result = await db.collection("fees").updateOne(
        {
            _id: fee._id,
            tenantId,
            [paidField]: { $gte: amount },
            appliedRefundIds: { $ne: refund.id }
        },
        {
            $inc: { [paidField]: -amount },
            $addToSet: { appliedRefundIds: refund.id }
        }
    );
    if (result.modifiedCount) {
        const updatedFee = await db.collection("fees").findOne({ _id: fee._id, tenantId });
        const total = Number(updatedFee.totalFee ?? updatedFee.totalFees ?? updatedFee.total ?? updatedFee.amount ?? 0);
        const paid = Math.max(0, Number(updatedFee[paidField] || 0));
        await db.collection("fees").updateOne(
            { _id: fee._id, tenantId },
            {
                $set: {
                    ...(updatedFee.pendingAmount !== undefined ? { pendingAmount: Math.max(0, total - paid) } : {}),
                    dueFee: Math.max(0, total - paid),
                    status: paid >= total ? "Paid" : paid > 0 ? "Partial" : "Pending",
                    updatedAt: new Date()
                }
            }
        );
    }

    const paymentUpdate = await db.collection("payments").updateOne(
        { _id: payment._id, appliedRefundIds: { $ne: refund.id } },
        {
            $inc: { refundedAmount: amount },
            $addToSet: { appliedRefundIds: refund.id }
        }
    );
    if (paymentUpdate.modifiedCount) {
        const refundedAmount = Number(payment.refundedAmount || 0) + amount;
        const status = refundedAmount >= Number(payment.amount)
            ? "refunded"
            : "partially_refunded";
        await db.collection("payments").updateOne(
            { _id: payment._id },
            { $set: { status, updatedAt: new Date() } }
        );
    }
    await db.collection("refunds").updateOne(
        { providerRefundId: refund.id },
        {
            $setOnInsert: {
                tenantId,
                paymentId: payment._id,
                providerPaymentId: refund.payment_id,
                providerRefundId: refund.id,
                amount,
                currency: payment.currency,
                status: "processed",
                createdAt: new Date()
            }
        },
        { upsert: true }
    );
}

async function processSubscriptionWebhook(db, eventName, entity) {
    if (!entity?.id) return;
    const states = {
        "subscription.authenticated": "authenticated",
        "subscription.activated": "active",
        "subscription.charged": "active",
        "subscription.pending": "pending",
        "subscription.halted": "past_due",
        "subscription.paused": "paused",
        "subscription.resumed": "active",
        "subscription.cancelled": "cancelled",
        "subscription.completed": "expired",
        "subscription.expired": "expired"
    };
    const status = states[eventName];
    if (!status) return;
    const notesTenantId = entity.notes?.tenantId;
    const tenantId = ObjectId.isValid(String(notesTenantId))
        ? new ObjectId(String(notesTenantId))
        : null;
    const subscription = await db.collection("subscriptions").findOne({
        providerSubscriptionId: entity.id,
        ...(tenantId ? { tenantId } : {})
    });
    if (!subscription) throw new Error("Subscription record was not found for the provider event");
    const now = new Date();
    await db.collection("subscriptions").updateOne(
        { _id: subscription._id, tenantId: subscription.tenantId },
        {
            $set: {
                status,
                cancelAtCycleEnd: Boolean(entity.cancel_at_cycle_end),
                currentPeriodEnd: entity.current_end ? new Date(entity.current_end * 1000) : subscription.currentPeriodEnd || null,
                updatedAt: now
            }
        }
    );
    await db.collection("tenants").updateOne(
        { _id: subscription.tenantId },
        {
            $set: {
                "subscription.planCode": subscription.planCode,
                "subscription.status": status,
                "subscription.providerSubscriptionId": entity.id,
                "subscription.cancelAtCycleEnd": Boolean(entity.cancel_at_cycle_end),
                "subscription.currentPeriodEnd": entity.current_end ? new Date(entity.current_end * 1000) : null,
                updatedAt: now
            }
        }
    );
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
        const outcome = await applyCapturedPayment(db, attempt, providerPayment, user.tenantContext.tenantId);

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
            success: true,
            paymentId: body.razorpay_payment_id,
            alreadyProcessed: outcome.alreadyProcessed
        }));
    } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: error.message }));
    }
}

export async function razorpayWebhook(req, res) {
    let rawBody;
    try {
        rawBody = await readRawBody(req);
    } catch (error) {
        res.writeHead(413, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ success: false, message: error.message }));
    }
    if (!verifyWebhookSignature(rawBody, req.headers["x-razorpay-signature"])) {
        res.writeHead(400, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ success: false, message: "Invalid webhook signature" }));
    }

    try {
        const event = JSON.parse(rawBody.toString("utf8"));
        const eventName = String(event.event || "");
        const eventId = String(req.headers["x-razorpay-event-id"] || "")
            || crypto.createHash("sha256").update(rawBody).digest("hex");
        const db = getRawDB();
        const deliveredAt = new Date();
        try {
            await db.collection("webhookDeliveries").updateOne(
                { provider: "razorpay", eventId },
                {
                    $setOnInsert: {
                        provider: "razorpay",
                        eventId,
                        eventName,
                        status: "received",
                        receivedAt: deliveredAt
                    }
                },
                { upsert: true }
            );
        } catch (error) {
            if (error.code !== 11000) throw error;
        }
        const delivery = await db.collection("webhookDeliveries").findOne({ provider: "razorpay", eventId });
        if (delivery?.status === "processed") {
            res.writeHead(200, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: true, duplicate: true }));
        }
        await db.collection("webhookDeliveries").updateOne(
            { provider: "razorpay", eventId, status: { $ne: "processed" } },
            { $set: { status: "processing", processingAt: new Date(), eventName } }
        );

        try {
            const payment = event.payload?.payment?.entity;
            const refund = event.payload?.refund?.entity;
            const subscription = event.payload?.subscription?.entity;
            if (eventName.startsWith("subscription.") && subscription) {
                await processSubscriptionWebhook(db, eventName, subscription);
            } else if (eventName === "refund.processed" && refund) {
                const paymentRecord = await db.collection("payments").findOne({
                    providerPaymentId: refund.payment_id
                });
                if (paymentRecord) await applyProcessedRefund(db, refund, paymentRecord.tenantId);
            } else if (payment && ["payment.captured", "order.paid"].includes(eventName)) {
                const attempt = await db.collection("paymentAttempts").findOne({
                    providerOrderId: payment.order_id,
                    purpose: "student_fee"
                });
                if (!attempt) throw new Error("Payment attempt was not found for the captured order");
                await applyCapturedPayment(db, attempt, payment, attempt.tenantId);
            } else if (payment && eventName === "payment.authorized") {
                const attempt = await db.collection("paymentAttempts").findOne({
                    providerOrderId: payment.order_id,
                    status: { $in: ["created", "authorized"] }
                });
                if (attempt) await db.collection("paymentAttempts").updateOne(
                    { _id: attempt._id, status: { $in: ["created", "authorized"] } },
                    { $set: { status: "authorized", updatedAt: new Date() } }
                );
            } else if (payment && eventName === "payment.failed") {
                const attempt = await db.collection("paymentAttempts").findOne({
                    providerOrderId: payment.order_id,
                    status: { $in: ["created", "authorized"] }
                });
                if (attempt) {
                    await db.collection("paymentAttempts").updateOne(
                        { _id: attempt._id, status: { $in: ["created", "authorized"] } },
                    {
                        $set: {
                            status: "failed",
                            failureCode: String(payment.error_code || "").slice(0, 100),
                            updatedAt: new Date()
                        }
                    }
                    );
                    await db.collection("feePaymentLocks").updateOne(
                        { tenantId: attempt.tenantId, feeId: attempt.feeId, lockId: attempt.lockId },
                        { $set: { status: "released", releasedAt: new Date(), updatedAt: new Date() } }
                    );
                }
            }
        } catch (error) {
            await db.collection("webhookDeliveries").updateOne(
                { provider: "razorpay", eventId },
                { $set: { status: "retry", error: error.message.slice(0, 200), updatedAt: new Date() } }
            );
            res.writeHead(500, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "Webhook event could not be reconciled" }));
        }

        await db.collection("webhookDeliveries").updateOne(
            { provider: "razorpay", eventId },
            { $set: { status: "processed", processedAt: new Date(), updatedAt: new Date() } }
        );
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: true }));
    } catch (error) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: "Invalid webhook payload" }));
    }
}
