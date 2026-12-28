import { io } from "socket.io-client";
import { BASE_URL, getToken } from "./api";

let socket = null;

/**
 * Returns or creates the singleton Socket.IO connection.
 */
export function getSocket() {
    const token = getToken();
    if (!token) {
        disconnectSocket();
        return null;
    }

    if (socket) {
        if (socket.auth?.token !== token) {
            socket.auth = { token };
            if (socket.connected) socket.disconnect();
            socket.connect();
        }
        return socket;
    }

    const socketUrl = BASE_URL.replace(/\/api\/?$/, "");

    socket = io(socketUrl, {
        auth: { token },
        transports: ["websocket", "polling"],
        reconnection: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
        timeout: 20000,
    });

    socket.on("connect", () => {
        window.dispatchEvent(new CustomEvent("edunest:realtime", {
            detail: { state: "connected" }
        }));
    });

    socket.on("disconnect", () => {
        window.dispatchEvent(new CustomEvent("edunest:realtime", {
            detail: { state: "disconnected" }
        }));
    });

    socket.on("connect_error", error => {
        console.warn("Realtime connection failed:", error.message);
        window.dispatchEvent(new CustomEvent("edunest:realtime", {
            detail: { state: "error" }
        }));
    });

    return socket;
}

/**
 * Subscribes a callback to a real-time event.
 * Returns an unsubscribe function.
 *
 * @param {string} event - Name of the event, e.g. "student:created"
 * @param {function} callback - Handler called when the event fires
 * @returns {function} unsubscribe - Call to clean up listener
 */
export function subscribeToEvent(event, callback) {
    const handler = (data) => {
        try {
            callback(data);
        } catch (err) {
            console.error(`Error in real-time handler for ${event}:`, err);
        }
    };

    let activeSocket = null;
    const attach = () => {
        const nextSocket = getSocket();
        if (!nextSocket || nextSocket === activeSocket) return;
        if (activeSocket) activeSocket.off(event, handler);
        activeSocket = nextSocket;
        activeSocket.on(event, handler);
    };
    attach();
    window.addEventListener("auth:changed", attach);

    return () => {
        window.removeEventListener("auth:changed", attach);
        if (activeSocket) activeSocket.off(event, handler);
    };
}

/**
 * Subscribes to multiple events with a single callback (useful for invalidating queries).
 *
 * @param {string[]} events - List of event names
 * @param {function} callback - Callback triggered when any of these events occurs
 * @returns {function} unsubscribeAll - Cleans up all listeners
 */
export function subscribeToEvents(events, callback) {
    const unsubs = events.map(e => subscribeToEvent(e, callback));
    return () => {
        unsubs.forEach(u => u());
    };
}

/**
 * Re-authenticates the existing singleton Socket.IO connection with the latest token
 * without dropping existing event listeners.
 */
export function reconnectSocket() {
    const token = getToken();
    if (!token) {
        disconnectSocket();
        return null;
    }
    if (socket) {
        socket.auth = { token };
        if (socket.connected) {
            socket.disconnect();
        }
        socket.connect();
        return socket;
    }
    return getSocket();
}

/**
 * Disconnects and resets the socket instance (e.g. on logout).
 */
export function disconnectSocket() {
    if (socket) {
        socket.disconnect();
        socket = null;
    }
}

if (typeof window !== "undefined") {
    window.addEventListener("auth:changed", reconnectSocket);
}
