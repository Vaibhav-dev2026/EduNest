import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { getNotifications, markAsRead, markAllAsRead } from "../services/notificationService";
import { getCurrentUser } from "../services/authService";
import { subscribeToEvents } from "../services/socketService";

const NotificationContext = createContext();

export function NotificationProvider({ children }) {
    const [notifications, setNotifications] = useState([]);
    const [unreadCount, setUnreadCount] = useState(0);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    const fetchNotifications = useCallback(async (isBackground = false) => {
        const currentUser = getCurrentUser();
        if (!currentUser) {
            setNotifications([]);
            setUnreadCount(0);
            return;
        }

        if (!isBackground) setLoading(true);
        setError(null);

        try {
            const res = await getNotifications();
            if (res && res.success) {
                setNotifications(res.data || []);
                setUnreadCount(res.unreadCount || 0);
            }
        } catch (err) {
            // Silently handle in background to avoid disrupting UX
            if (!isBackground) {
                setError("Unable to load notifications.");
            }
        } finally {
            if (!isBackground) setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchNotifications();

        // Real-time socket subscription for instant notification updates
        const unsubscribe = subscribeToEvents([
            "notification:created",
            "notice:created",
            "notice:updated",
            "material:created",
            "fees:created",
            "fees:updated",
            "student:created",
            "student:updated",
            "teacher:created",
            "teacher:updated",
            "attendance:created",
            "profile:updated",
            "tenant:data_changed"
        ], () => {
            fetchNotifications(true);
        });

        // High-efficiency polling (25s interval, pauses when tab is hidden)
        const intervalId = setInterval(() => {
            if (document.visibilityState === "visible") {
                fetchNotifications(true);
            }
        }, 25000);

        const handleVisibilityChange = () => {
            if (document.visibilityState === "visible") {
                fetchNotifications(true);
            }
        };

        const handleAuthChanged = () => {
            fetchNotifications(false);
        };
        const handleRealtimeState = event => {
            if (event.detail?.state === "connected") fetchNotifications(true);
        };

        document.addEventListener("visibilitychange", handleVisibilityChange);
        window.addEventListener("focus", handleVisibilityChange);
        window.addEventListener("auth:changed", handleAuthChanged);
        window.addEventListener("edunest:realtime", handleRealtimeState);

        return () => {
            unsubscribe();
            clearInterval(intervalId);
            document.removeEventListener("visibilitychange", handleVisibilityChange);
            window.removeEventListener("focus", handleVisibilityChange);
            window.removeEventListener("auth:changed", handleAuthChanged);
            window.removeEventListener("edunest:realtime", handleRealtimeState);
        };
    }, [fetchNotifications]);

    const handleMarkAsRead = async (id) => {
        try {
            // Optimistic update
            setNotifications(prev =>
                prev.map(n => (n._id === id || n.notificationId === id ? { ...n, read: true } : n))
            );
            setUnreadCount(prev => Math.max(0, prev - 1));

            await markAsRead(id);
        } catch (err) {
            fetchNotifications(true);
        }
    };

    const handleMarkAllAsRead = async () => {
        try {
            // Optimistic update
            setNotifications(prev => prev.map(n => ({ ...n, read: true })));
            setUnreadCount(0);

            await markAllAsRead();
        } catch (err) {
            fetchNotifications(true);
        }
    };

    return (
        <NotificationContext.Provider
            value={{
                notifications,
                unreadCount,
                loading,
                error,
                refresh: () => fetchNotifications(false),
                markAsRead: handleMarkAsRead,
                markAllAsRead: handleMarkAllAsRead
            }}
        >
            {children}
        </NotificationContext.Provider>
    );
}

export function useNotifications() {
    return useContext(NotificationContext);
}
