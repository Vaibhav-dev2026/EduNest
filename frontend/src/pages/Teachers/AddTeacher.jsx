import { useState } from "react";
import { useNavigate } from "react-router-dom";

import AdminLayout from "../../layouts/AdminLayout";
import PageHeader from "../../components/common/PageHeader";
import Button from "../../components/common/Button";
import Input from "../../components/common/Input";

import { addTeacher } from "../../services/teacherService";
import { validateMobile, validateEmail } from "../../utils/validators";

const INITIAL_TEACHER = {
    teacherId: "",
    firstName: "",
    lastName: "",
    gender: "",
    dob: "",
    mobile: "",
    email: "",
    qualification: "",
    specialization: "",
    experience: "",
    joiningDate: "",
    salary: "",
    address: "",
    status: "Active",
    loginPassword: "",
    confirmPassword: "",
};

function AddTeacher() {
    const navigate = useNavigate();

    const [teacher, setTeacher] = useState({ ...INITIAL_TEACHER });
    const [errors, setErrors] = useState({});
    const [isSaving, setIsSaving] = useState(false);
    const [apiError, setApiError] = useState(null);
    const [apiSuccess, setApiSuccess] = useState(null);
    const [showPassword, setShowPassword] = useState(false);

    const handleChange = (event) => {
        const { name, value } = event.target;
        setTeacher((prev) => ({ ...prev, [name]: value }));
        if (errors[name]) setErrors((prev) => ({ ...prev, [name]: "" }));
    };

    const handleReset = () => {
        setTeacher({ ...INITIAL_TEACHER });
        setErrors({});
        setApiError(null);
        setApiSuccess(null);
    };

    const validateForm = () => {
        const errs = {};

        if (!teacher.firstName || !teacher.firstName.trim()) {
            errs.firstName = "First Name is required.";
        }
        if (!teacher.lastName || !teacher.lastName.trim()) {
            errs.lastName = "Last Name is required.";
        }
        if (!teacher.specialization) {
            errs.specialization = "Select Subject / Specialization";
        }

        if (teacher.mobile) {
            const mobileErr = validateMobile(teacher.mobile, false);
            if (mobileErr) errs.mobile = mobileErr;
        }
        if (!teacher.email || !teacher.email.trim()) {
            errs.email = "Email Address is required.";
        } else {
            const emailErr = validateEmail(teacher.email, false);
            if (emailErr) errs.email = emailErr;
        }
        if (teacher.dob) {
            const dobDate = new Date(teacher.dob);
            if (!isNaN(dobDate.getTime()) && dobDate > new Date()) {
                errs.dob = "Date of Birth cannot be in the future.";
            }
        }
        if (teacher.experience !== "" && teacher.experience !== undefined && teacher.experience !== null) {
            const expNum = Number(teacher.experience);
            if (isNaN(expNum) || expNum < 0) errs.experience = "Experience must be a non-negative number";
        }
        if (teacher.salary !== "" && teacher.salary !== undefined && teacher.salary !== null) {
            const salNum = Number(teacher.salary);
            if (isNaN(salNum) || salNum < 0) errs.salary = "Salary must be a non-negative amount";
        }

        // Password validation — only if admin typed something
        if (teacher.loginPassword) {
            if (teacher.loginPassword.length < 6) {
                errs.loginPassword = "Password must be at least 6 characters.";
            }
            if (teacher.loginPassword !== teacher.confirmPassword) {
                errs.confirmPassword = "Passwords do not match.";
            }
        }

        setErrors(errs);
        return Object.keys(errs).length === 0;
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setApiError(null);
        setApiSuccess(null);

        if (!validateForm()) return;

        setIsSaving(true);
        try {
            const payload = {
                teacherId: teacher.teacherId,
                firstName: teacher.firstName.trim(),
                lastName: teacher.lastName.trim(),
                fullName: `${teacher.firstName.trim()} ${teacher.lastName.trim()}`,
                gender: teacher.gender,
                dob: teacher.dob,
                mobile: teacher.mobile ? teacher.mobile.trim() : "",
                email: teacher.email ? teacher.email.trim() : "",
                qualification: teacher.qualification,
                specialization: teacher.specialization,
                experience: teacher.experience,
                joiningDate: teacher.joiningDate,
                salary: teacher.salary,
                address: teacher.address,
                status: teacher.status,
            };
            if (teacher.loginPassword) {
                payload.loginPassword = teacher.loginPassword;
            }

            const result = await addTeacher(payload);

            const credLine = result?.tempPassword
                ? `Login credentials → Email: ${payload.email}  |  Password: ${result.tempPassword}`
                : result?.loginNote || "";

            setApiSuccess(
                `Teacher Added Successfully! ${credLine ? `\n📋 ${credLine} (share with teacher)` : ""}`
            );
            setTimeout(() => navigate("/teachers"), result?.loginCreated ? 3500 : 1500);
        } catch (error) {
            setApiError(error.message || "Failed To Add Teacher");
            setIsSaving(false);
        }
    };

    return (
        <AdminLayout>
            <PageHeader title="Add Teacher" subtitle="Register New Faculty Member" />

            <div className="card shadow-sm border-0 mt-4">
                <div className="card-body p-4">
                    {apiError && (
                        <div className="alert alert-danger d-flex align-items-center gap-2 mb-4">
                            <i className="bi bi-exclamation-triangle-fill"></i> {apiError}
                        </div>
                    )}
                    {apiSuccess && (
                        <div className="alert alert-success mb-4" style={{ whiteSpace: "pre-line" }}>
                            <i className="bi bi-check-circle-fill me-2"></i>{apiSuccess}
                        </div>
                    )}

                    <form onSubmit={handleSubmit}>
                        <div className="row">
                            {/* Teacher ID */}
                            <div className="col-md-4 mb-3">
                                <label className="form-label fw-semibold">Teacher ID</label>
                                <Input
                                    type="text"
                                    name="teacherId"
                                    value={teacher.teacherId}
                                    placeholder="Auto Generated (e.g. TCH001)"
                                    readOnly
                                    className="bg-light"
                                />
                            </div>

                            {/* First Name */}
                            <div className="col-md-4 mb-3">
                                <label className="form-label fw-semibold">
                                    First Name <span className="text-danger">*</span>
                                </label>
                                <Input
                                    type="text"
                                    name="firstName"
                                    value={teacher.firstName}
                                    onChange={handleChange}
                                    placeholder="Enter First Name"
                                    className={errors.firstName ? "is-invalid" : ""}
                                />
                                {errors.firstName && (
                                    <small className="text-danger d-block mt-1">{errors.firstName}</small>
                                )}
                            </div>

                            {/* Last Name */}
                            <div className="col-md-4 mb-3">
                                <label className="form-label fw-semibold">
                                    Last Name <span className="text-danger">*</span>
                                </label>
                                <Input
                                    type="text"
                                    name="lastName"
                                    value={teacher.lastName}
                                    onChange={handleChange}
                                    placeholder="Enter Last Name"
                                    className={errors.lastName ? "is-invalid" : ""}
                                />
                                {errors.lastName && (
                                    <small className="text-danger d-block mt-1">{errors.lastName}</small>
                                )}
                            </div>

                            {/* Gender */}
                            <div className="col-md-4 mb-3">
                                <label className="form-label fw-semibold">Gender</label>
                                <select
                                    className="form-select"
                                    name="gender"
                                    value={teacher.gender}
                                    onChange={handleChange}
                                >
                                    <option value="">Select Gender</option>
                                    <option value="Male">Male</option>
                                    <option value="Female">Female</option>
                                    <option value="Other">Other</option>
                                </select>
                            </div>

                            {/* Date of Birth */}
                            <div className="col-md-4 mb-3">
                                <label className="form-label fw-semibold">Date of Birth</label>
                                <Input
                                    type="date"
                                    name="dob"
                                    value={teacher.dob}
                                    onChange={handleChange}
                                    className={errors.dob ? "is-invalid" : ""}
                                />
                                {errors.dob && (
                                    <small className="text-danger d-block mt-1">{errors.dob}</small>
                                )}
                            </div>

                            {/* Mobile */}
                            <div className="col-md-4 mb-3">
                                <label className="form-label fw-semibold">Mobile Number</label>
                                <Input
                                    type="text"
                                    name="mobile"
                                    value={teacher.mobile}
                                    onChange={handleChange}
                                    placeholder="10-digit mobile number"
                                    className={errors.mobile ? "is-invalid" : ""}
                                />
                                {errors.mobile && (
                                    <small className="text-danger d-block mt-1">{errors.mobile}</small>
                                )}
                            </div>

                            {/* Email */}
                            <div className="col-md-6 mb-3">
                                <label className="form-label fw-semibold">
                                    Email Address <span className="text-danger">*</span>
                                </label>
                                <Input
                                    type="email"
                                    name="email"
                                    value={teacher.email}
                                    onChange={handleChange}
                                    placeholder="teacher@example.com"
                                    className={errors.email ? "is-invalid" : ""}
                                />
                                {errors.email && (
                                    <small className="text-danger d-block mt-1">{errors.email}</small>
                                )}
                            </div>

                            {/* Qualification */}
                            <div className="col-md-6 mb-3">
                                <label className="form-label fw-semibold">Qualification</label>
                                <Input
                                    type="text"
                                    name="qualification"
                                    value={teacher.qualification}
                                    onChange={handleChange}
                                    placeholder="e.g. M.Tech, Ph.D, MCA"
                                />
                            </div>

                            {/* Specialization */}
                            <div className="col-md-4 mb-3">
                                <label className="form-label fw-semibold">
                                    Specialization / Subject <span className="text-danger">*</span>
                                </label>
                                <select
                                    className={`form-select ${errors.specialization ? "is-invalid" : ""}`}
                                    name="specialization"
                                    value={teacher.specialization}
                                    onChange={handleChange}
                                >
                                    <option value="">Select Subject</option>
                                    <option value="Full Stack Development">Full Stack Development</option>
                                    <option value="React.js">React.js</option>
                                    <option value="Node.js">Node.js</option>
                                    <option value="Python">Python</option>
                                    <option value="Java">Java</option>
                                    <option value="PHP & Laravel">PHP &amp; Laravel</option>
                                    <option value="Database Systems">Database Systems</option>
                                    <option value="Web Development">Web Development</option>
                                </select>
                                {errors.specialization && (
                                    <small className="text-danger d-block mt-1">{errors.specialization}</small>
                                )}
                            </div>

                            {/* Experience */}
                            <div className="col-md-4 mb-3">
                                <label className="form-label fw-semibold">Experience (Years)</label>
                                <Input
                                    type="number"
                                    name="experience"
                                    min="0"
                                    step="0.5"
                                    value={teacher.experience}
                                    onChange={handleChange}
                                    placeholder="e.g. 3"
                                    className={errors.experience ? "is-invalid" : ""}
                                />
                                {errors.experience && (
                                    <small className="text-danger d-block mt-1">{errors.experience}</small>
                                )}
                            </div>

                            {/* Joining Date */}
                            <div className="col-md-4 mb-3">
                                <label className="form-label fw-semibold">Joining Date</label>
                                <Input
                                    type="date"
                                    name="joiningDate"
                                    value={teacher.joiningDate}
                                    onChange={handleChange}
                                />
                            </div>

                            {/* Salary */}
                            <div className="col-md-4 mb-3">
                                <label className="form-label fw-semibold">Salary (₹)</label>
                                <Input
                                    type="number"
                                    name="salary"
                                    min="0"
                                    value={teacher.salary}
                                    onChange={handleChange}
                                    placeholder="e.g. 45000"
                                    className={errors.salary ? "is-invalid" : ""}
                                />
                                {errors.salary && (
                                    <small className="text-danger d-block mt-1">{errors.salary}</small>
                                )}
                            </div>

                            {/* Status */}
                            <div className="col-md-4 mb-3">
                                <label className="form-label fw-semibold">Status</label>
                                <select
                                    className="form-select"
                                    name="status"
                                    value={teacher.status}
                                    onChange={handleChange}
                                >
                                    <option value="Active">Active</option>
                                    <option value="Inactive">Inactive</option>
                                </select>
                            </div>

                            {/* Address */}
                            <div className="col-12 mb-3">
                                <label className="form-label fw-semibold">Address</label>
                                <textarea
                                    className="form-control"
                                    rows="2"
                                    name="address"
                                    value={teacher.address}
                                    onChange={handleChange}
                                    placeholder="Residential Address"
                                />
                            </div>
                        </div>

                        {/* ── Login Credentials Section ─────────────────────── */}
                        <div className="border rounded p-3 mb-4 bg-light">
                            <div className="d-flex align-items-center mb-3 gap-2">
                                <i className="bi bi-shield-lock-fill text-primary fs-5"></i>
                                <span className="fw-bold">Login Credentials</span>
                                <span className="badge bg-info text-dark ms-1">Optional</span>
                            </div>
                            <p className="text-muted small mb-3">
                                Set a custom login password for this teacher. If left blank, the system
                                will auto-generate one using the mobile number (or <code>TeacherID@123</code>).
                                The final credentials will be shown after saving.
                            </p>
                            <div className="row">
                                {/* Login Email — read-only mirror */}
                                <div className="col-md-4 mb-3">
                                    <label className="form-label fw-semibold">Login Email</label>
                                    <input
                                        type="text"
                                        className="form-control bg-white"
                                        value={teacher.email || "— fill Email field above —"}
                                        readOnly
                                        tabIndex={-1}
                                    />
                                    <small className="text-muted">Same as Email Address above</small>
                                </div>

                                {/* Login Password */}
                                <div className="col-md-4 mb-3">
                                    <label className="form-label fw-semibold">Login Password</label>
                                    <div className="input-group">
                                        <input
                                            type={showPassword ? "text" : "password"}
                                            className={`form-control ${errors.loginPassword ? "is-invalid" : ""}`}
                                            name="loginPassword"
                                            value={teacher.loginPassword}
                                            onChange={handleChange}
                                            placeholder="Min 6 characters (optional)"
                                            autoComplete="new-password"
                                        />
                                        <button
                                            type="button"
                                            className="btn btn-outline-secondary"
                                            onClick={() => setShowPassword((v) => !v)}
                                            tabIndex={-1}
                                        >
                                            <i className={`bi ${showPassword ? "bi-eye-slash" : "bi-eye"}`}></i>
                                        </button>
                                    </div>
                                    {errors.loginPassword && (
                                        <small className="text-danger d-block mt-1">{errors.loginPassword}</small>
                                    )}
                                </div>

                                {/* Confirm Password */}
                                <div className="col-md-4 mb-3">
                                    <label className="form-label fw-semibold">Confirm Password</label>
                                    <input
                                        type={showPassword ? "text" : "password"}
                                        className={`form-control ${errors.confirmPassword ? "is-invalid" : ""}`}
                                        name="confirmPassword"
                                        value={teacher.confirmPassword}
                                        onChange={handleChange}
                                        placeholder="Re-enter password"
                                        autoComplete="new-password"
                                    />
                                    {errors.confirmPassword && (
                                        <small className="text-danger d-block mt-1">{errors.confirmPassword}</small>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Action Buttons */}
                        <div className="d-flex gap-2 mt-2">
                            <Button
                                type="submit"
                                text={isSaving ? "Saving..." : "Save Teacher"}
                                className="btn btn-primary"
                                disabled={isSaving}
                            />
                            <Button
                                type="button"
                                text="Reset"
                                className="btn btn-warning"
                                onClick={handleReset}
                                disabled={isSaving}
                            />
                            <Button
                                type="button"
                                text="Cancel"
                                className="btn btn-secondary"
                                onClick={() => navigate("/teachers")}
                                disabled={isSaving}
                            />
                        </div>
                    </form>
                </div>
            </div>
        </AdminLayout>
    );
}

export default AddTeacher;
