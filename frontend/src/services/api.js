const BASE_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";

function getToken() {
    return sessionStorage.getItem("token") || localStorage.getItem("token");
}

function getTenantId() {
    const user = sessionStorage.getItem("user") || localStorage.getItem("user");
    if (!user) return null;
    try {
        return JSON.parse(user).tenantId || null;
    } catch {
        return null;
    }
}

async function apiRequest(endpoint, method = "GET", body = null) {
    const token = getToken();

    const headers = {
        "Content-Type": "application/json"
    };

    if (token) {
        headers["Authorization"] = `Bearer ${token}`;
    }
    const tenantId = getTenantId();
    if (tenantId) {
        headers["X-Tenant-ID"] = tenantId;
    }

    const options = {
        method,
        headers
    };

    if (body) {
        options.body = JSON.stringify(body);
    }

    try {
        const response = await fetch(`${BASE_URL}${endpoint}`, options);
        const data = await response.json();

        if (!response.ok) {
            // Handle HTTP 401 Unauthorized — session invalid/expired
            if (response.status === 401 && !endpoint.startsWith("/login") && !endpoint.startsWith("/signup")) {
                sessionStorage.removeItem("token");
                sessionStorage.removeItem("isLoggedIn");
                sessionStorage.removeItem("user");
                if (window.location.pathname !== "/login") {
                    window.location.href = "/login";
                }
            }

            throw new Error(data.message || "Something went wrong.");
        }

        return data;
    } catch (error) {
        console.error("API Error :", error.message);
        throw error;
    }
}

export default apiRequest;