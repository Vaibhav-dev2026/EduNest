import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import AuthLayout from "../../layouts/AuthLayout";
import Button from "../../components/common/Button";
import Input from "../../components/common/Input";
import { verifyEmail } from "../../services/authService";

function VerifyEmail() {
    const location = useLocation();
    const navigate = useNavigate();
    const [email, setEmail] = useState(location.state?.email || "");
    const [otp, setOtp] = useState("");
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [busy, setBusy] = useState(false);

    async function submit(event) {
        event.preventDefault();
        setBusy(true);
        setError("");
        setMessage("");
        try {
            const result = await verifyEmail({ email, otp });
            setMessage(result.message || "Email verified");
            setTimeout(() => navigate("/login"), 1200);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusy(false);
        }
    }

    async function resend() {
        setBusy(true);
        setError("");
        setMessage("");
        try {
            const apiUrl = process.env.REACT_APP_API_URL || "http://localhost:5000";
            const response = await fetch(`${apiUrl}/auth/email/request-otp`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email })
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.message || "Could not request a new code");
            setMessage(result.message);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusy(false);
        }
    }

    return (
        <AuthLayout>
            <h2 className="h4 text-center mb-3">Verify your email</h2>
            <p className="text-muted text-center">Enter the one-time code sent to your email.</p>
            {error && <div className="alert alert-danger">{error}</div>}
            {message && <div className="alert alert-info">{message}</div>}
            <form onSubmit={submit}>
                <div className="mb-3">
                    <label className="form-label" htmlFor="verify-email-address">Email address</label>
                    <Input id="verify-email-address" type="email" name="email" value={email} onChange={event => setEmail(event.target.value)} required />
                </div>
                <div className="mb-3">
                    <label className="form-label" htmlFor="verify-email-otp">6-digit verification code</label>
                    <Input id="verify-email-otp" type="text" name="otp" value={otp} onChange={event => setOtp(event.target.value)} inputMode="numeric" pattern="[0-9]{6}" maxLength="6" required />
                </div>
                <Button type="submit" text={busy ? "Verifying..." : "Verify email"} className="btn btn-primary w-100" disabled={busy} />
            </form>
            <button type="button" className="btn btn-link w-100 mt-2" onClick={resend} disabled={busy || !email}>
                Resend code
            </button>
            <div className="text-center mt-2"><Link to="/login">Back to login</Link></div>
        </AuthLayout>
    );
}

export default VerifyEmail;
