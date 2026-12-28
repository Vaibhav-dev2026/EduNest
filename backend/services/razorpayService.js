import crypto from "crypto";

export function isRazorpayConfigured() {
    return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

export function verifyPaymentSignature(orderId, paymentId, signature) {
    if (!isRazorpayConfigured()) return false;
    const expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
        .update(`${orderId}|${paymentId}`)
        .digest("hex");
    try {
        return crypto.timingSafeEqual(
            Buffer.from(expected),
            Buffer.from(String(signature || ""))
        );
    } catch {
        return false;
    }
}

export function verifyWebhookSignature(rawBody, signature) {
    if (!isRazorpayConfigured() || !process.env.RAZORPAY_WEBHOOK_SECRET) return false;
    const expected = crypto.createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET)
        .update(rawBody)
        .digest("hex");
    try {
        return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(String(signature || "")));
    } catch {
        return false;
    }
}
