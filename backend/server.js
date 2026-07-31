import http from "http";
import dotenv from "dotenv";

import { connectDB } from "./config/database.js";
import apiRoutes from "./routes/apiRoutes.js";

dotenv.config();

const PORT = process.env.PORT || 5000;

await connectDB();

const server = http.createServer(async (req, res) => {

    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");

    if (req.method === "OPTIONS") {

        res.writeHead(200);

        res.end();

        return;

    }

    await apiRoutes(req, res);

});

server.listen(PORT, () => {

    console.log(`🚀 Server Running : http://localhost:${PORT}`);

});