import { useState } from "react";
import { Link } from "react-router-dom";

import AuthLayout from "../../layouts/AuthLayout";
import Button from "../../components/common/Button";
import Input from "../../components/common/Input";
import logo from "../../assets/logo/logo.jpeg";
import { requestPasswordReset, resetPassword } from "../../services/authService";

function ForgotPassword() {
    const [email, setEmail] = useState("");
    const [otp, setOtp] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [resetRequested, setResetRequested] = useState(false);
    const [busy, setBusy] = useState(false);

    const handleRequestReset = async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        setMessage("");
        try {
            const result = await requestPasswordReset(email);
            setResetRequested(true);
            setMessage(result.message || "If the account exists, a reset code has been sent.");
        } catch (requestError) {
            setError(requestError.message || "Could not request a password reset.");
        } finally {
            setBusy(false);
        }
    };

    const handleResetPassword = async (event) => {
        event.preventDefault();
        if (newPassword.length < 8) {
            setError("Password must be at least 8 characters.");
            return;
        }
        if (newPassword !== confirmPassword) {
            setError("Passwords do not match.");
            return;
        }

        setBusy(true);
        setError("");
        setMessage("");
        try {
            const result = await resetPassword({ email, otp, newPassword });
            setMessage(result.message || "Password reset successfully. You can now log in.");
            setResetRequested(false);
        } catch (requestError) {
            setError(requestError.message || "Could not reset the password.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <AuthLayout>
            <div className="text-center mb-4">
                <img
                    src={logo}
                    alt="EduNest"
                    width="90"
                    className="mb-3"
                />

                <h2 className="fw-bold">Forgot Password</h2>

                <p className="text-muted">
                    Enter your registered email address
                </p>
            </div>

            {message && <div className="alert alert-info" role="status">{message}</div>}
            {error && <div className="alert alert-danger" role="alert">{error}</div>}
            {!resetRequested ? (
                <form onSubmit={handleRequestReset}>
                    <div className="mb-3">
                        <label className="form-label" htmlFor="email">Email Address</label>
                        <Input
                            type="email"
                            name="email"
                            id="email"
                            placeholder="Enter Email"
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                            required
                        />
                    </div>
                    <div className="d-grid">
                        <Button
                            type="submit"
                            text={busy ? "Requesting..." : "Request reset code"}
                            className="btn btn-primary"
                            disabled={busy}
                        />
                    </div>
                </form>
            ) : (
                <form onSubmit={handleResetPassword}>
                    <div className="mb-3">
                        <label className="form-label" htmlFor="reset-otp">6-digit reset code</label>
                        <Input
                            id="reset-otp"
                            type="text"
                            name="otp"
                            value={otp}
                            onChange={(event) => setOtp(event.target.value)}
                            inputMode="numeric"
                            pattern="[0-9]{6}"
                            maxLength="6"
                            required
                        />
                    </div>
                    <div className="mb-3">
                        <label className="form-label" htmlFor="new-password">New password</label>
                        <Input
                            id="new-password"
                            type="password"
                            name="newPassword"
                            value={newPassword}
                            onChange={(event) => setNewPassword(event.target.value)}
                            minLength="8"
                            autoComplete="new-password"
                            required
                        />
                    </div>
                    <div className="mb-3">
                        <label className="form-label" htmlFor="confirm-password">Confirm new password</label>
                        <Input
                            id="confirm-password"
                            type="password"
                            name="confirmPassword"
                            value={confirmPassword}
                            onChange={(event) => setConfirmPassword(event.target.value)}
                            minLength="8"
                            autoComplete="new-password"
                            required
                        />
                    </div>
                    <div className="d-grid">
                        <Button
                            type="submit"
                            text={busy ? "Resetting..." : "Reset password"}
                            className="btn btn-primary"
                            disabled={busy}
                        />
                    </div>
                </form>
            )}

            <div className="text-center mt-4">
                <Link to="/login" className="text-decoration-none fw-bold">
                    Back to Login
                </Link>
            </div>
        </AuthLayout>
    );
}

export default ForgotPassword;