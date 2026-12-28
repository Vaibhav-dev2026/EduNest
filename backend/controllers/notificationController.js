import { getRawDB } from "../config/database.js";
import { ObjectId } from "mongodb";

export async function getNotifications(req, res, user) {
    const db = getRawDB();
    const tenantId = user.tenantContext?.tenantId;
    const items = await db.collection("notifications").find({
        tenantId,
        $or: [{ recipientId: String(user._id) }, { recipientRole: user.role }]
    }).sort({ createdAt: -1 }).limit(100).toArray();
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: true, notifications: items }));
}

export async function markNotificationRead(req, res, user, notificationId) {
    const db = getRawDB();
    const tenantId = user.tenantContext?.tenantId;
    const result = await db.collection("notifications").updateOne(
        { _id: ObjectId.isValid(notificationId) ? new ObjectId(notificationId) : notificationId, tenantId, recipientId: String(user._id) },
        { $set: { read: true, readAt: new Date() } }
    );
    res.writeHead(result.matchedCount ? 200 : 404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: Boolean(result.matchedCount) }));
}
