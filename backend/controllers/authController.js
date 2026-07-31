import { getDB } from "../config/database.js";

export async function login(req, res) {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", async () => {
        try {
            const { email, password } = JSON.parse(body);
            if (!email || !password) {
                res.writeHead(400, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({ success: false, message: "Email and password are required" }));
            }

            const db = getDB();
            const user = await db.collection("users").findOne({ email: email.toLowerCase() });

            if (!user || user.password !== password) {
                res.writeHead(401, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({ success: false, message: "Invalid email or password" }));
            }

            if (user.status !== "Active") {
                res.writeHead(403, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({ success: false, message: "Account is inactive. Contact Administrator." }));
            }

            // Simulating a token for demonstration (in production, use JWT)
            const token = `token_${user._id}_${Date.now()}`;

            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({
                success: true,
                message: "Login successful",
                token,
                user: {
                    id: user._id,
                    userId: user.userId,
                    firstName: user.firstName,
                    lastName: user.lastName,
                    fullName: `${user.firstName || ''} ${user.lastName || ''}`.trim(),
                    email: user.email,
                    role: user.role,
                    referenceId: user.referenceId,
                    status: user.status
                }
            }));
        } catch (error) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, message: error.message }));
        }
    });
}

export async function signup(req, res) {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", async () => {
        try {
            const data = JSON.parse(body);
            const db = getDB();
            
            // Check if email already exists
            const existingUser = await db.collection("users").findOne({ email: data.email.toLowerCase() });
            if (existingUser) {
                res.writeHead(400, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({ success: false, message: "Email is already registered" }));
            }

            // Names handling
            const nameParts = (data.fullName || "").split(" ");
            const firstName = nameParts[0] || "";
            const lastName = nameParts.slice(1).join(" ") || "";

            // Ensure role is valid
            const allowedRoles = ["admin", "teacher", "student"];
            // Convert to lowercase just in case the frontend sends uppercase
            const incomingRole = (data.role || "").toLowerCase();
            const userRole = allowedRoles.includes(incomingRole) ? incomingRole : "student";
            
            // Generate sequential referenceId
            let referenceId = null;
            if (userRole === "teacher") {
                const count = await db.collection("users").countDocuments({ role: "teacher" });
                referenceId = `TCH${String(count + 1).padStart(3, '0')}`;
            } else if (userRole === "student") {
                const count = await db.collection("users").countDocuments({ role: "student" });
                referenceId = `STU${String(count + 1).padStart(3, '0')}`;
            }

            const newUser = {
                userId: `USR${Date.now().toString().slice(-6)}`,
                firstName: firstName,
                lastName: lastName,
                mobile: data.mobile || "",
                email: data.email.toLowerCase(),
                gender: data.gender || "",
                password: data.password,
                role: userRole,
                referenceId: referenceId,
                status: "Active",
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            };

            const result = await db.collection("users").insertOne(newUser);
            
            res.writeHead(201, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ 
                success: true, 
                message: "Account created successfully", 
                insertedId: result.insertedId 
            }));
        } catch (error) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, message: error.message }));
        }
    });
}
