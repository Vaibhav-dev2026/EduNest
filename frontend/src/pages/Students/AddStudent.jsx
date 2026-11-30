import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";

import AdminLayout from "../../layouts/AdminLayout";
import PageHeader from "../../components/common/PageHeader";
import Button from "../../components/common/Button";
import Input from "../../components/common/Input";

import { addStudent } from "../../services/studentService";
import { getCourses } from "../../services/courseService";
import { getBatches } from "../../services/batchService";
import { validateMobile, validateEmail } from "../../utils/validators";

const INITIAL_STUDENT = {
    studentId: "",
    firstName: "",
    lastName: "",
    gender: "",
    dob: "",
    mobile: "",
    email: "",
    address: "",
    courseId: "",
    batchId: "",
    joiningDate: "",
    status: "Active",
    loginPassword: "",
    confirmPassword: "",
};

function AddStudent() {
    const navigate = useNavigate();

    const [student, setStudent] = useState({ ...INITIAL_STUDENT });
    const [errors, setErrors] = useState({});
    const [isSaving, setIsSaving] = useState(false);
    const [apiError, setApiError] = useState(null);
    const [apiSuccess, setApiSuccess] = useState(null);
    const [courses, setCourses] = useState([]);
    const [batches, setBatches] = useState([]);
    const [showPassword, setShowPassword] = useState(false);

    useEffect(() => {
        getCourses()
            .then((data) => {
                if (Array.isArray(data)) setCourses(data);
                else if (data && Array.isArray(data.courses)) setCourses(data.courses);
            })
            .catch(() => setCourses([]));
        getBatches()
            .then((data) => {
                if (Array.isArray(data)) setBatches(data);
                else if (data && Array.isArray(data.batches)) setBatches(data.batches);
            })
            .catch(() => setBatches([]));
    }, []);

    const handleChange = (event) => {
        const { name, value } = event.target;
        setStudent((prev) => ({ ...prev, [name]: value }));
        if (errors[name]) setErrors((prev) => ({ ...prev, [name]: "" }));
    };

    function validateForm() {
        const errs = {};

        if (!student.firstName.trim()) errs.firstName = "First Name is required";
        if (!student.lastName.trim()) errs.lastName = "Last Name is required";

        const mobileErr = validateMobile(student.mobile, true);
        if (mobileErr) errs.mobile = mobileErr;

        const emailErr = validateEmail(student.email, true);
        if (emailErr) errs.email = emailErr;

        if (student.dob) {
            const dobDate = new Date(student.dob);
            if (!isNaN(dobDate.getTime()) && dobDate > new Date()) {
                errs.dob = "Date of Birth cannot be in the future.";
            }
        }

        if (!student.courseId) errs.courseId = "Please select a Course";
        if (!student.batchId) errs.batchId = "Please select a Batch";

        // Password validation — only if admin typed something
        if (student.loginPassword) {
            if (student.loginPassword.length < 6) {
                errs.loginPassword = "Password must be at least 6 characters.";
            }
            if (student.loginPassword !== student.confirmPassword) {
                errs.confirmPassword = "Passwords do not match.";
            }
        }

        setErrors(errs);
        return Object.keys(errs).length === 0;
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setApiError(null);
        setApiSuccess(null);

        if (!validateForm()) return;

        setIsSaving(true);
        try {
            // Build payload — strip UI-only fields; pass loginPassword only if filled
            const payload = {
                studentId: student.studentId,
                firstName: student.firstName.trim(),
                lastName: student.lastName.trim(),
                gender: student.gender,
                dob: student.dob,
                mobile: student.mobile.trim(),
                email: student.email.trim(),
                address: student.address.trim(),
                courseId: student.courseId,
                batchId: student.batchId,
                joiningDate: student.joiningDate,
                status: student.status,
            };
            if (student.loginPassword) {
                payload.loginPassword = student.loginPassword;
            }

            const result = await addStudent(payload);

            const credLine = result?.tempPassword
                ? `Login credentials → Email: ${payload.email}  |  Password: ${result.tempPassword}`
                : result?.loginNote || "";

            setApiSuccess(
                `Student Added Successfully! ${credLine ? `\n📋 ${credLine} (share with student)` : ""}`
            );
            setTimeout(() => navigate("/students"), result?.loginCreated ? 4000 : 1500);
        } catch (error) {
            setApiError(error.message || "Failed To Add Student");
            setIsSaving(false);
        }
    }

    return (
        <AdminLayout>
            <PageHeader title="Add Student" subtitle="Create New Student Record" />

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

                            {/* Student ID — auto-generated */}
                            <div className="col-md-4 mb-3">
                                <label className="form-label fw-semibold">Student ID</label>
                                <Input
                                    type="text"
                                    name="studentId"
                                    value={student.studentId}
                                    placeholder="Auto Generated (e.g. EDU001)"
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
                                    value={student.firstName}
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
                                    value={student.lastName}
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
                                    value={student.gender}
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
                                    value={student.dob}
                                    onChange={handleChange}
                                    className={errors.dob ? "is-invalid" : ""}
                                />
                                {errors.dob && (
                                    <small className="text-danger d-block mt-1">{errors.dob}</small>
                                )}
                            </div>

                            {/* Mobile */}
                            <div className="col-md-4 mb-3">
                                <label className="form-label fw-semibold">
                                    Mobile Number <span className="text-danger">*</span>
                                </label>
                                <Input
                                    type="text"
                                    name="mobile"
                                    value={student.mobile}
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
                                    value={student.email}
                                    onChange={handleChange}
                                    placeholder="student@example.com"
                                    className={errors.email ? "is-invalid" : ""}
                                />
                                {errors.email && (
                                    <small className="text-danger d-block mt-1">{errors.email}</small>
                                )}
                            </div>

                            {/* Course */}
                            <div className="col-md-3 mb-3">
                                <label className="form-label fw-semibold">
                                    Course <span className="text-danger">*</span>
                                </label>
                                <select
                                    className={`form-select ${errors.courseId ? "is-invalid" : ""}`}
                                    name="courseId"
                                    value={student.courseId}
                                    onChange={handleChange}
                                >
                                    <option value="">Select Course</option>
                                    {courses.length > 0 ? (
                                        courses.map((c) => (
                                            <option
                                                key={c._id || c.courseId || c.courseCode}
                                                value={c.courseCode || c.courseId || c._id}
                                            >
                                                {c.courseName || c.name}
                                            </option>
                                        ))
                                    ) : (
                                        <>
                                            <option value="CRS001">MERN Stack</option>
                                            <option value="CRS002">React JS</option>
                                            <option value="CRS003">PHP</option>
                                            <option value="CRS004">Java</option>
                                            <option value="CRS005">Python</option>
                                        </>
                                    )}
                                </select>
                                {errors.courseId && (
                                    <small className="text-danger d-block mt-1">{errors.courseId}</small>
                                )}
                            </div>

                            {/* Batch */}
                            <div className="col-md-3 mb-3">
                                <label className="form-label fw-semibold">
                                    Batch <span className="text-danger">*</span>
                                </label>
                                <select
                                    className={`form-select ${errors.batchId ? "is-invalid" : ""}`}
                                    name="batchId"
                                    value={student.batchId}
                                    onChange={handleChange}
                                >
                                    <option value="">Select Batch</option>
                                    {batches.length > 0 ? (
                                        batches.map((b) => (
                                            <option
                                                key={b._id || b.batchId || b.batchCode}
                                                value={b.batchCode || b.batchId || b._id}
                                            >
                                                {b.batchName || b.name}
                                            </option>
                                        ))
                                    ) : (
                                        <>
                                            <option value="BAT001">Morning</option>
                                            <option value="BAT002">Evening</option>
                                            <option value="BAT003">Weekend</option>
                                        </>
                                    )}
                                </select>
                                {errors.batchId && (
                                    <small className="text-danger d-block mt-1">{errors.batchId}</small>
                                )}
                            </div>

                            {/* Joining Date */}
                            <div className="col-md-4 mb-3">
                                <label className="form-label fw-semibold">Joining Date</label>
                                <Input
                                    type="date"
                                    name="joiningDate"
                                    value={student.joiningDate}
                                    onChange={handleChange}
                                />
                            </div>

                            {/* Status */}
                            <div className="col-md-4 mb-3">
                                <label className="form-label fw-semibold">Status</label>
                                <select
                                    className="form-select"
                                    name="status"
                                    value={student.status}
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
                                    value={student.address}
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
                                Set a custom login password for this student. If left blank, the system
                                will auto-generate one using the mobile number (or <code>StudentID@123</code>).
                                The final credentials will be shown after saving.
                            </p>
                            <div className="row">
                                {/* Login Email — read-only mirror */}
                                <div className="col-md-4 mb-3">
                                    <label className="form-label fw-semibold">Login Email</label>
                                    <input
                                        type="text"
                                        className="form-control bg-white"
                                        value={student.email || "— fill Email field above —"}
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
                                            value={student.loginPassword}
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
                                        value={student.confirmPassword}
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
                                className="btn btn-primary"
                                disabled={isSaving}
                            >
                                {isSaving ? "Saving..." : "Save Student"}
                            </Button>
                            <Button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => navigate("/students")}
                                disabled={isSaving}
                            >
                                Cancel
                            </Button>
                        </div>
                    </form>
                </div>
            </div>
        </AdminLayout>
    );
}

export default AddStudent;
