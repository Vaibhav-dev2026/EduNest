const API_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";

export async function login(credentials) {
    const response = await fetch(`${API_URL}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(userData)
    });

    const data = await response.json();
    if (!response.ok) {
        throw new Error(data.message || "Failed to create account");
    }

    return data;
}

export async function verifyEmail(payload) {
    const response = await fetch(`${API_URL}/auth/email/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Failed to verify email");
    return data;
}

export async function requestPasswordReset(email) {
    const response = await fetch(`${API_URL}/auth/password/request-reset`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Could not request a password reset");
    return data;
}

export async function resetPassword(payload) {
    const response = await fetch(`${API_URL}/auth/password/reset`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Could not reset the password");
    return data;
}

export function getToken() {
    return sessionStorage.getItem("token") || localStorage.getItem("token");
}

export function getCurrentUser() {
    const userStr = sessionStorage.getItem("user") || localStorage.getItem("user");
    if (!userStr) return null;
    try {
        return JSON.parse(userStr);
    } catch {
        return null;
    }
}

/**
 * Save user session safely into tab-isolated sessionStorage
 * and localStorage for single-tab persistence.
 */
export function setCurrentSession(token, user) {
    sessionStorage.setItem("token", token);
    sessionStorage.setItem("isLoggedIn", "true");
    sessionStorage.setItem("user", JSON.stringify(user));

    localStorage.setItem("token", token);
    localStorage.setItem("isLoggedIn", "true");
    localStorage.setItem("user", JSON.stringify(user));
    window.dispatchEvent(new Event("auth:changed"));
}

/**
 * Logout clears only the current tab session so other open tabs/roles remain active.
 */
export function logout() {
    sessionStorage.removeItem("token");
    sessionStorage.removeItem("isLoggedIn");
    sessionStorage.removeItem("user");
    window.dispatchEvent(new Event("auth:changed"));

    const localUser = localStorage.getItem("user");
    if (localUser) {
        try {
            const parsed = JSON.parse(localUser);
            const user = getCurrentUser();
            if (user && parsed.id === user.id) {
                localStorage.removeItem("token");
                localStorage.removeItem("isLoggedIn");
                localStorage.removeItem("user");
            }
        } catch (e) {}
    }
    window.location.href = "/login";
}
