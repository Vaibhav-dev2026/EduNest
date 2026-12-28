import http from "http";
import dotenv from "dotenv";

import { connectDB } from "./config/database.js";
import apiRoutes from "./routes/apiRoutes.js";
import { processEmailOutbox } from "./services/emailService.js";
import { initSocket } from "./services/socketService.js";

dotenv.config();

const PORT = process.env.PORT || 5000;
const allowedOrigins = (process.env.CORS_ORIGINS || "http://localhost:3000,https://edunest-xi.vercel.app")
    .split(",")
    .map(origin => origin.trim())
    .filter(Boolean);

await connectDB();

const requestCounts = new Map();

const server = http.createServer(async (req, res) => {

    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()");
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
    }
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Tenant-ID");

    if (req.method === "OPTIONS") {

        res.writeHead(200);

        res.end();

        return;

    }

    const now = Date.now();
    const ip = req.socket.remoteAddress || "unknown";
    const bucket = requestCounts.get(ip) || { count: 0, resetAt: now + 60 * 1000 };
    if (now >= bucket.resetAt) {
        bucket.count = 0;
        bucket.resetAt = now + 60 * 1000;
    }
    bucket.count++;
    requestCounts.set(ip, bucket);
    if (bucket.count > 300) {
        res.writeHead(429, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, message: "Too many requests" }));
        return;
    }

    await apiRoutes(req, res);

});

initSocket(server);

setInterval(() => {
    processEmailOutbox().catch(error => {
        console.error("Email outbox worker failed:", error.message);
    });
}, 60 * 1000).unref();

server.listen(PORT, () => {

    console.log(`🚀 Server Running : http://localhost:${PORT}`);

});