import { reconnectSocket, disconnectSocket } from "./socketService";

// Backend API URL
// Local development:
// REACT_APP_API_URL=http://localhost:5000
//
// Production (Vercel):
// REACT_APP_API_URL=https://edunest-uhlb.onrender.com

const API_URL =
    process.env.REACT_APP_API_URL || "http://localhost:5000";

export async function login(credentials) {
    const response = await fetch(`${API_URL}/login`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(credentials)
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Failed to login");
    }

    return data;
}

export async function signup(userData) {
    const response = await fetch(`${API_URL}/signup`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(userData)
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(
            data.message || "Failed to create account"
        );
    }

    return data;
}

export async function forgotPassword(email) {
    const response = await fetch(`${API_URL}/forgot-password`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({ email })
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Failed to process forgot password request");
    }

    return data;
}

export async function resetPassword(payload) {
    const response = await fetch(`${API_URL}/reset-password`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Failed to reset password");
    }

    return data;
}

export function getToken() {
    return (
        sessionStorage.getItem("token") ||
        localStorage.getItem("token")
    );
}

export function getCurrentUser() {
    const userStr =
        sessionStorage.getItem("user") ||
        localStorage.getItem("user");

    if (!userStr) return null;

    try {
        return JSON.parse(userStr);
    } catch {
        return null;
    }
}

export function setCurrentSession(token, user, rememberMe = true) {
    sessionStorage.setItem("token", token);
    sessionStorage.setItem("isLoggedIn", "true");
    sessionStorage.setItem("user", JSON.stringify(user));

    if (rememberMe) {
        localStorage.setItem("token", token);
        localStorage.setItem("isLoggedIn", "true");
        localStorage.setItem("user", JSON.stringify(user));
        localStorage.setItem("rememberMe", "true");
        if (user && user.email) {
            localStorage.setItem("rememberedEmail", user.email);
        }
    } else {
        localStorage.removeItem("token");
        localStorage.removeItem("isLoggedIn");
        localStorage.removeItem("user");
        localStorage.removeItem("rememberMe");
        localStorage.removeItem("rememberedEmail");
    }

    reconnectSocket();
    window.dispatchEvent(new Event("auth:changed"));
}

export function logout() {
    sessionStorage.removeItem("token");
    sessionStorage.removeItem("isLoggedIn");
    sessionStorage.removeItem("user");

    localStorage.removeItem("token");
    localStorage.removeItem("isLoggedIn");
    localStorage.removeItem("user");
    // Preserve rememberedEmail if rememberMe was chosen

    disconnectSocket();
    window.dispatchEvent(new Event("auth:changed"));
    window.location.href = "/login";
}
