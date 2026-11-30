import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthLayout from "../../layouts/AuthLayout";
import logo from "../../assets/logo/logo.jpeg";
import { forgotPassword, resetPassword } from "../../services/authService";

function ForgotPassword() {
    const navigate = useNavigate();

    // Step 1: Request Code | Step 2: Enter Code & New Password | Step 3: Success
    const [step, setStep] = useState(1);

    const [email, setEmail] = useState("");
    const [resetCode, setResetCode] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");

    const [verifiedUser, setVerifiedUser] = useState(null);
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    const [isLoading, setIsLoading] = useState(false);
    const [apiError, setApiError] = useState("");
    const [apiSuccess, setApiSuccess] = useState("");
    const [fieldErrors, setFieldErrors] = useState({});
    const [countdown, setCountdown] = useState(3);

    // Auto-redirect on step 3
    useEffect(() => {
        if (step === 3) {
            const timer = setInterval(() => {
                setCountdown(c => {
                    if (c <= 1) {
                        clearInterval(timer);
                        navigate("/login");
                        return 0;
                    }
                    return c - 1;
                });
            }, 1000);
            return () => clearInterval(timer);
        }
    }, [step, navigate]);

    // Handle Step 1: Send verification code
    const handleRequestCode = async (e) => {
        e.preventDefault();
        setApiError("");
        setApiSuccess("");
        const errors = {};

        if (!email.trim()) {
            errors.email = "Email address is required";
        } else if (!/^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(email.trim())) {
            errors.email = "Please enter a valid email address";
        }

        if (Object.keys(errors).length > 0) {
            setFieldErrors(errors);
            return;
        }

        setFieldErrors({});
        setIsLoading(true);

        try {
            const res = await forgotPassword(email.trim());
            setVerifiedUser(res.user || { email: email.trim(), name: "User", role: "ACCOUNT" });
            if (res.resetCode) {
                setResetCode(res.resetCode);
            }
            setApiSuccess("Account verified! A 6-digit verification code has been issued.");
            setStep(2);
        } catch (err) {
            setApiError(err.message || "Failed to process request. Please try again.");
        } finally {
            setIsLoading(false);
        }
    };

    // Handle Step 2: Reset password
    const handleResetPassword = async (e) => {
        e.preventDefault();
        setApiError("");
        setApiSuccess("");
        const errors = {};

        if (!resetCode.trim()) {
            errors.resetCode = "Verification code is required";
        } else if (resetCode.trim().length !== 6) {
            errors.resetCode = "Verification code must be 6 digits";
        }

        if (!newPassword.trim()) {
            errors.newPassword = "New password is required";
        } else if (newPassword.trim().length < 6) {
            errors.newPassword = "Password must be at least 6 characters long";
        }

        if (!confirmPassword.trim()) {
            errors.confirmPassword = "Confirm password is required";
        } else if (newPassword !== confirmPassword) {
            errors.confirmPassword = "Passwords do not match";
        }

        if (Object.keys(errors).length > 0) {
            setFieldErrors(errors);
            return;
        }

        setFieldErrors({});
        setIsLoading(true);

        try {
            await resetPassword({
                email: email.trim(),
                resetCode: resetCode.trim(),
                newPassword: newPassword.trim()
            });
            setStep(3);
        } catch (err) {
            setApiError(err.message || "Failed to reset password. Please check the code and try again.");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <AuthLayout>
            <div className="text-center mb-4">
                <img src={logo} alt="EduNest" width="85" className="mb-3 rounded-3 shadow-sm" />
                <h3 className="fw-bold mb-1" style={{ color: "var(--text-dark)" }}>
                    {step === 3 ? "Password Updated" : "Reset Password"}
                </h3>
                <p className="text-muted small mb-0">
                    {step === 1 && "Enter your registered email to receive a verification code"}
                    {step === 2 && "Enter your verification code and set a new password"}
                    {step === 3 && "Your password has been changed successfully"}
                </p>
            </div>

            {/* Global Alerts */}
            {apiError && (
                <div className="alert alert-danger d-flex align-items-center gap-2 py-2 px-3 mb-3 rounded-3" role="alert">
                    <i className="bi bi-exclamation-triangle-fill flex-shrink-0"></i>
                    <span className="small">{apiError}</span>
                </div>
            )}
            {apiSuccess && step !== 3 && (
                <div className="alert alert-success d-flex align-items-center gap-2 py-2 px-3 mb-3 rounded-3" role="alert">
                    <i className="bi bi-check-circle-fill flex-shrink-0"></i>
                    <span className="small">{apiSuccess}</span>
                </div>
            )}

            {/* STEP 1: Email Form */}
            {step === 1 && (
                <form onSubmit={handleRequestCode} noValidate>
                    <div className="mb-3">
                        <label className="form-label fw-medium small" htmlFor="reset-email">
                            Registered Email Address
                        </label>
                        <div className="input-group">
                            <span className="input-group-text bg-white border-end-0">
                                <i className="bi bi-envelope text-muted"></i>
                            </span>
                            <input
                                id="reset-email"
                                type="email"
                                className={`form-control border-start-0 ps-0 ${fieldErrors.email ? "is-invalid" : ""}`}
                                placeholder="e.g. user@edunest.com"
                                value={email}
                                onChange={(e) => {
                                    setEmail(e.target.value);
                                    if (fieldErrors.email) setFieldErrors(prev => ({ ...prev, email: "" }));
                                }}
                                disabled={isLoading}
                                autoFocus
                            />
                        </div>
                        {fieldErrors.email && (
                            <small className="text-danger d-block mt-1">{fieldErrors.email}</small>
                        )}
                    </div>

                    <div className="d-grid mb-3">
                        <button
                            type="submit"
                            className="btn btn-primary py-2 fw-semibold"
                            disabled={isLoading}
                        >
                            {isLoading ? (
                                <>
                                    <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
                                    Verifying Account...
                                </>
                            ) : (
                                <>
                                    <i className="bi bi-shield-check me-2"></i>
                                    Continue
                                </>
                            )}
                        </button>
                    </div>

                    <div className="text-center mt-3">
                        <Link to="/login" className="text-decoration-none small fw-semibold" style={{ color: "var(--primary)" }}>
                            <i className="bi bi-arrow-left me-1"></i> Back to Sign In
                        </Link>
                    </div>
                </form>
            )}

            {/* STEP 2: Code & New Password Form */}
            {step === 2 && (
                <form onSubmit={handleResetPassword} noValidate>
                    {/* Account Info Pill */}
                    {verifiedUser && (
                        <div className="bg-light p-2.5 rounded-3 border mb-3 text-center">
                            <span className="badge bg-primary bg-opacity-10 text-primary px-2.5 py-1.5 fw-semibold small">
                                <i className="bi bi-person-check-fill me-1"></i>
                                {verifiedUser.name} &bull; {verifiedUser.role}
                            </span>
                            <div className="text-muted small mt-1 font-monospace">{email}</div>
                        </div>
                    )}

                    {/* Verification Code */}
                    <div className="mb-3">
                        <div className="d-flex justify-content-between align-items-center mb-1">
                            <label className="form-label fw-medium small mb-0" htmlFor="reset-code">
                                6-Digit Verification Code
                            </label>
                            {resetCode && (
                                <span className="badge bg-success bg-opacity-10 text-success small font-monospace">
                                    Code: {resetCode}
                                </span>
                            )}
                        </div>
                        <div className="input-group">
                            <span className="input-group-text bg-white border-end-0">
                                <i className="bi bi-key text-muted"></i>
                            </span>
                            <input
                                id="reset-code"
                                type="text"
                                maxLength="6"
                                className={`form-control border-start-0 ps-0 font-monospace text-center fs-5 fw-bold letter-spacing-1 ${fieldErrors.resetCode ? "is-invalid" : ""}`}
                                placeholder="123456"
                                value={resetCode}
                                onChange={(e) => {
                                    setResetCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                                    if (fieldErrors.resetCode) setFieldErrors(prev => ({ ...prev, resetCode: "" }));
                                }}
                                disabled={isLoading}
                                autoFocus
                            />
                        </div>
                        {fieldErrors.resetCode && (
                            <small className="text-danger d-block mt-1">{fieldErrors.resetCode}</small>
                        )}
                    </div>

                    {/* New Password */}
                    <div className="mb-3">
                        <label className="form-label fw-medium small" htmlFor="new-password">
                            New Password
                        </label>
                        <div className="input-group">
                            <span className="input-group-text bg-white border-end-0">
                                <i className="bi bi-lock text-muted"></i>
                            </span>
                            <input
                                id="new-password"
                                type={showNewPassword ? "text" : "password"}
                                className={`form-control border-start-0 border-end-0 ps-0 ${fieldErrors.newPassword ? "is-invalid" : ""}`}
                                placeholder="Enter new password (min 6 characters)"
                                value={newPassword}
                                onChange={(e) => {
                                    setNewPassword(e.target.value);
                                    if (fieldErrors.newPassword) setFieldErrors(prev => ({ ...prev, newPassword: "" }));
                                }}
                                disabled={isLoading}
                            />
                            <button
                                type="button"
                                className="input-group-text bg-white border-start-0"
                                onClick={() => setShowNewPassword(v => !v)}
                                tabIndex={-1}
                            >
                                <i className={`bi ${showNewPassword ? "bi-eye-slash" : "bi-eye"} text-muted`}></i>
                            </button>
                        </div>
                        {fieldErrors.newPassword && (
                            <small className="text-danger d-block mt-1">{fieldErrors.newPassword}</small>
                        )}
                    </div>

                    {/* Confirm Password */}
                    <div className="mb-3">
                        <label className="form-label fw-medium small" htmlFor="confirm-password">
                            Confirm New Password
                        </label>
                        <div className="input-group">
                            <span className="input-group-text bg-white border-end-0">
                                <i className="bi bi-lock-fill text-muted"></i>
                            </span>
                            <input
                                id="confirm-password"
                                type={showConfirmPassword ? "text" : "password"}
                                className={`form-control border-start-0 border-end-0 ps-0 ${fieldErrors.confirmPassword ? "is-invalid" : ""}`}
                                placeholder="Re-enter new password"
                                value={confirmPassword}
                                onChange={(e) => {
                                    setConfirmPassword(e.target.value);
                                    if (fieldErrors.confirmPassword) setFieldErrors(prev => ({ ...prev, confirmPassword: "" }));
                                }}
                                disabled={isLoading}
                            />
                            <button
                                type="button"
                                className="input-group-text bg-white border-start-0"
                                onClick={() => setShowConfirmPassword(v => !v)}
                                tabIndex={-1}
                            >
                                <i className={`bi ${showConfirmPassword ? "bi-eye-slash" : "bi-eye"} text-muted`}></i>
                            </button>
                        </div>
                        {fieldErrors.confirmPassword && (
                            <small className="text-danger d-block mt-1">{fieldErrors.confirmPassword}</small>
                        )}
                    </div>

                    <div className="d-grid mb-2">
                        <button
                            type="submit"
                            className="btn btn-primary py-2 fw-semibold"
                            disabled={isLoading}
                        >
                            {isLoading ? (
                                <>
                                    <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
                                    Resetting Password...
                                </>
                            ) : (
                                <>
                                    <i className="bi bi-check2-circle me-2"></i>
                                    Set New Password
                                </>
                            )}
                        </button>
                    </div>

                    <div className="d-flex justify-content-between align-items-center mt-3">
                        <button
                            type="button"
                            className="btn btn-link p-0 text-decoration-none small text-muted"
                            onClick={() => {
                                setStep(1);
                                setApiError("");
                                setApiSuccess("");
                            }}
                        >
                            <i className="bi bi-arrow-left me-1"></i> Change Email
                        </button>
                        <Link to="/login" className="text-decoration-none small fw-semibold" style={{ color: "var(--primary)" }}>
                            Back to Sign In
                        </Link>
                    </div>
                </form>
            )}

            {/* STEP 3: Success Screen */}
            {step === 3 && (
                <div className="text-center py-3">
                    <div className="mb-3">
                        <i className="bi bi-check-circle-fill text-success" style={{ fontSize: "3.5rem" }}></i>
                    </div>
                    <h5 className="fw-bold text-dark mb-2">Password Reset Complete!</h5>
                    <p className="text-muted small mb-4">
                        Your account password has been updated successfully. You can now use your new password to sign in.
                    </p>
                    <div className="d-grid mb-3">
                        <button
                            className="btn btn-primary py-2 fw-semibold"
                            onClick={() => navigate("/login")}
                        >
                            <i className="bi bi-box-arrow-in-right me-2"></i>
                            Sign In Now
                        </button>
                    </div>
                    <small className="text-muted">
                        Automatically redirecting in <span className="fw-bold text-primary">{countdown}s</span>...
                    </small>
                </div>
            )}
        </AuthLayout>
    );
}

export default ForgotPassword;
