import { useEffect, useMemo, useState } from "react";
import apiRequest from "../../services/api";
import { getCurrentUser } from "../../services/authService";

function historyKey(user) {
    return `edunest-support:${user.id || user.email || "current"}`;
}

function readHistory(key) {
    try {
        const saved = JSON.parse(sessionStorage.getItem(key) || "[]");
        return Array.isArray(saved)
            ? saved.filter(item => ["user", "assistant"].includes(item.role)
                && typeof item.content === "string").slice(-20)
            : [];
    } catch {
        sessionStorage.removeItem(key);
        return [];
    }
}

function HelpAssistant() {
    const [user, setUser] = useState(getCurrentUser());
    const [open, setOpen] = useState(false);
    const storageKey = useMemo(() => user ? historyKey(user) : "", [user]);
    const [messages, setMessages] = useState([]);
    const [historyLoadedKey, setHistoryLoadedKey] = useState("");
    const [message, setMessage] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        const updateUser = () => setUser(getCurrentUser());
        window.addEventListener("auth:changed", updateUser);
        return () => window.removeEventListener("auth:changed", updateUser);
    }, []);

    useEffect(() => {
        setMessages(storageKey ? readHistory(storageKey) : []);
        setHistoryLoadedKey(storageKey);
    }, [storageKey]);

    useEffect(() => {
        if (storageKey && historyLoadedKey === storageKey) {
            sessionStorage.setItem(storageKey, JSON.stringify(messages.slice(-20)));
        }
    }, [messages, storageKey, historyLoadedKey]);

    if (!user) return null;

    async function sendQuestion(question = message) {
        const query = String(question || "").trim();
        if (!query || busy) return;
        const nextMessages = [...messages, { role: "user", content: query }];
        setMessages(nextMessages);
        setMessage("");
        setError("");
        setBusy(true);
        try {
            const result = await apiRequest("/ai/chat", "POST", { message: query });
            setMessages(previous => [...previous, {
                role: "assistant",
                content: result.answer || "I could not find a verified answer."
            }]);
        } catch (requestError) {
            setError(requestError.message || "The support assistant is unavailable.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="position-fixed bottom-0 end-0 m-3" style={{ zIndex: 1050 }}>
            {open && (
                <section className="card shadow mb-2" style={{ width: "min(360px, calc(100vw - 2rem))" }} aria-label="EduNest support chat">
                    <div className="card-header d-flex justify-content-between align-items-center">
                        <strong>EduNest Help</strong>
                        <button type="button" className="btn-close" aria-label="Close support chat" onClick={() => setOpen(false)} />
                    </div>
                    <div className="card-body overflow-auto" style={{ maxHeight: "min(55vh, 420px)" }} aria-live="polite">
                        {messages.length === 0 && (
                            <div>
                                <p className="text-muted">Ask about EduNest. Answers use verified help content and your permitted account data.</p>
                                <div className="d-flex flex-wrap gap-2">
                                    {["Where can I see my attendance?", "How do I reset my password?"].map(question => (
                                        <button key={question} type="button" className="btn btn-sm btn-outline-primary" onClick={() => sendQuestion(question)}>
                                            {question}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                        {messages.map((item, index) => (
                            <div key={`${item.role}-${index}`} className={`mb-3 ${item.role === "user" ? "text-end" : ""}`}>
                                <small className="d-block text-muted">{item.role === "user" ? "You" : "EduNest Help"}</small>
                                <span className={`d-inline-block rounded px-3 py-2 ${item.role === "user" ? "bg-primary text-white" : "bg-light"}`}>
                                    {item.content}
                                </span>
                            </div>
                        ))}
                        {busy && <div className="text-muted" role="status">Looking for a verified answer…</div>}
                        {error && <div className="alert alert-danger mt-2 mb-0">{error}</div>}
                    </div>
                    <form className="card-footer d-flex gap-2" onSubmit={event => {
                        event.preventDefault();
                        sendQuestion();
                    }}>
                        <input
                            className="form-control"
                            value={message}
                            onChange={event => setMessage(event.target.value)}
                            aria-label="Ask EduNest Help"
                            placeholder="Type your question"
                            maxLength="1000"
                            disabled={busy}
                        />
                        <button type="submit" className="btn btn-primary" disabled={busy || !message.trim()}>Send</button>
                    </form>
                </section>
            )}
            <button type="button" className="btn btn-primary rounded-pill shadow" aria-expanded={open} onClick={() => setOpen(value => !value)}>
                {open ? "Close help" : "Help"}
            </button>
        </div>
    );
}

export default HelpAssistant;
