import React, { useEffect, useState } from "react";
import TeacherLayout from "../../layouts/TeacherLayout";
import PageHeader from "../../components/common/PageHeader";
import Loader from "../../components/common/Loader";
import { getCurrentUser } from "../../services/authService";
import { getTeacherProfile, updateTeacher } from "../../services/teacherService";

// Helper: display value or "Not Available"
function NA(value) {
    if (value === null || value === undefined || String(value).trim() === "") {
        return "Not Available";
    }
    return value;
}

function TeacherProfile() {
    // Re-read user from localStorage on every render so it's always fresh
    const user = getCurrentUser() || {};

    const [profile, setProfile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [editMode, setEditMode] = useState(false);
    const [form, setForm] = useState({});
    const [saving, setSaving] = useState(false);
    const [successMsg, setSuccessMsg] = useState(null);
    const [saveError, setSaveError] = useState(null);

    useEffect(() => {
        loadProfile();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    async function loadProfile() {
        setLoading(true);
        setError(null);
        try {
            // Use the dedicated /teachers/profile endpoint that matches
            // by referenceId first, then by email — server-side, case-insensitive
            const referenceId = user.referenceId || user.teacherId || "";
            const email = user.email || "";

            const teacher = await getTeacherProfile(referenceId, email);

            setProfile(teacher);
            setForm({ ...teacher });
        } catch (err) {
            // If the server returned 404, show a helpful message but NOT an error banner
            if (err.message && err.message.toLowerCase().includes("no teacher profile")) {
                setError("no_profile"); // sentinel — handled specially in JSX
            } else {
                setError("Failed to load your profile. Please refresh the page or contact the Admin.");
            }
        } finally {
            setLoading(false);
        }
    }

    function handleChange(e) {
        const { name, value } = e.target;
        setForm(prev => ({ ...prev, [name]: value }));
    }

    async function handleSave(e) {
        e.preventDefault();
        setSaving(true);
        setSaveError(null);
        setSuccessMsg(null);
        try {
            const updateData = { ...form };
            delete updateData._id;
            await updateTeacher(profile._id, updateData);
            setSuccessMsg("Profile updated successfully!");
            setEditMode(false);
            // Refresh profile after save so displayed data is always current
            await loadProfile();
        } catch (err) {
            setSaveError("Failed to update profile. Please try again.");
        } finally {
            setSaving(false);
        }
    }

    // Format date strings (ISO → DD/MM/YYYY) safely
    function formatDate(dateStr) {
        if (!dateStr) return null;
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return dateStr; // return as-is if not parseable
        return d.toLocaleDateString("en-GB");
    }

    // ── Render ─────────────────────────────────────────────────────────────

    return (
        <TeacherLayout>
            <PageHeader title="My Profile" subtitle="View and manage your teacher details" />

            {loading && <Loader text="Loading profile..." />}

            {/* General fetch error */}
            {!loading && error && error !== "no_profile" && (
                <div className="alert alert-danger mt-4">
                    <i className="bi bi-exclamation-triangle-fill me-2"></i>
                    {error}
                    <button className="btn btn-sm btn-outline-danger ms-3" onClick={loadProfile}>
                        Retry
                    </button>
                </div>
            )}

            {/* No profile linked — informational, not alarming */}
            {!loading && error === "no_profile" && (
                <div className="alert alert-warning mt-4 d-flex align-items-start gap-3">
                    <i className="bi bi-person-x fs-4 mt-1"></i>
                    <div>
                        <strong>Profile not linked yet.</strong>
                        <p className="mb-1 mt-1">
                            No teacher record was found for your account
                            {user.referenceId ? ` (ID: ${user.referenceId})` : ""}
                            {user.email ? ` / ${user.email}` : ""}.
                        </p>
                        <p className="mb-0 text-muted small">
                            Please ask the Admin to create your teacher profile and link it to your account.
                        </p>
                    </div>
                </div>
            )}

            {/* Profile card — only shown when loaded successfully */}
            {!loading && !error && profile && (
                <div className="card shadow-sm border-0 mt-4">
                    <div className="card-body p-4">
                        {successMsg && (
                            <div className="alert alert-success d-flex align-items-center gap-2">
                                <i className="bi bi-check-circle-fill"></i> {successMsg}
                            </div>
                        )}
                        {saveError && (
                            <div className="alert alert-danger d-flex align-items-center gap-2">
                                <i className="bi bi-exclamation-triangle-fill"></i> {saveError}
                            </div>
                        )}

                        {/* Card header */}
                        <div className="d-flex justify-content-between align-items-center border-bottom pb-3 mb-4">
                            <div className="d-flex align-items-center gap-3">
                                {/* Avatar / Photo */}
                                {profile.photo ? (
                                    <img
                                        src={profile.photo}
                                        alt="Teacher Photo"
                                        className="rounded-circle object-fit-cover border"
                                        style={{ width: 56, height: 56 }}
                                        onError={e => { e.target.style.display = "none"; }}
                                    />
                                ) : (
                                    <div
                                        className="rounded-circle bg-primary text-white d-flex align-items-center justify-content-center fw-bold fs-4"
                                        style={{ width: 56, height: 56, flexShrink: 0 }}
                                    >
                                        {(profile.firstName || user.firstName || "T")[0].toUpperCase()}
                                    </div>
                                )}
                                <div>
                                    <h5 className="mb-0 fw-bold">
                                        {profile.firstName || ""} {profile.lastName || ""}
                                    </h5>
                                    <small className="text-muted">
                                        {profile.teacherId || user.referenceId || ""}
                                        {profile.subject ? ` · ${profile.subject}` : ""}
                                    </small>
                                </div>
                            </div>
                            {!editMode && (
                                <button
                                    className="btn btn-outline-primary btn-sm"
                                    onClick={() => { setEditMode(true); setSaveError(null); setSuccessMsg(null); }}
                                >
                                    <i className="bi bi-pencil me-1"></i> Edit Profile
                                </button>
                            )}
                        </div>

                        {/* ── VIEW MODE ─────────────────────────────────────── */}
                        {!editMode && (
                            <div className="row">
                                {[
                                    { label: "Teacher ID",      value: NA(profile.teacherId || user.referenceId) },
                                    { label: "First Name",      value: NA(profile.firstName) },
                                    { label: "Last Name",       value: NA(profile.lastName) },
                                    { label: "Full Name",       value: NA(`${profile.firstName || ""} ${profile.lastName || ""}`.trim()) },
                                    { label: "Email",           value: NA(profile.email || user.email) },
                                    { label: "Mobile",          value: NA(profile.mobile) },
                                    { label: "Gender",          value: NA(profile.gender) },
                                    { label: "Date of Birth",   value: NA(formatDate(profile.dob || profile.dateOfBirth)) },
                                    { label: "Qualification",   value: NA(profile.qualification) },
                                    { label: "Specialization",  value: NA(profile.specialization || profile.subject) },
                                    { label: "Experience",      value: profile.experience ? `${profile.experience}` : "Not Available" },
                                    { label: "Joining Date",    value: NA(formatDate(profile.joiningDate)) },
                                    { label: "Salary",          value: profile.salary ? `₹${Number(profile.salary).toLocaleString("en-IN")}` : "Not Available" },
                                    { label: "Address",         value: NA(profile.address) },
                                ].map(({ label, value }) => (
                                    <div className="col-md-6 mb-3" key={label}>
                                        <label className="text-muted small text-uppercase" style={{ fontSize: "0.72rem", letterSpacing: "0.05em" }}>
                                            {label}
                                        </label>
                                        <div className="fw-semibold">{value}</div>
                                    </div>
                                ))}

                                {/* Status badge */}
                                <div className="col-md-6 mb-3">
                                    <label className="text-muted small text-uppercase" style={{ fontSize: "0.72rem", letterSpacing: "0.05em" }}>
                                        Status
                                    </label>
                                    <div>
                                        <span className={`badge ${
                                            profile.status === "Active"   ? "bg-success" :
                                            profile.status === "Inactive" ? "bg-danger"  :
                                            "bg-secondary"
                                        }`}>
                                            {profile.status || "Not Available"}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* ── EDIT MODE ─────────────────────────────────────── */}
                        {editMode && (
                            <form onSubmit={handleSave}>
                                <div className="row">
                                    {[
                                        { label: "First Name",     name: "firstName" },
                                        { label: "Last Name",      name: "lastName" },
                                        { label: "Mobile",         name: "mobile" },
                                        { label: "Qualification",  name: "qualification" },
                                        { label: "Specialization", name: "specialization" },
                                        { label: "Subject",        name: "subject" },
                                        { label: "Experience",     name: "experience" },
                                        { label: "Address",        name: "address" },
                                        { label: "Salary",         name: "salary" },
                                        { label: "Date of Birth",  name: "dob" },
                                        { label: "Joining Date",   name: "joiningDate" },
                                    ].map(({ label, name }) => (
                                        <div className="col-md-6 mb-3" key={name}>
                                            <label className="form-label">{label}</label>
                                            <input
                                                type={name === "dob" || name === "joiningDate" ? "date" : "text"}
                                                className="form-control"
                                                name={name}
                                                value={form[name] || ""}
                                                onChange={handleChange}
                                            />
                                        </div>
                                    ))}

                                    {/* Gender */}
                                    <div className="col-md-6 mb-3">
                                        <label className="form-label">Gender</label>
                                        <select className="form-select" name="gender" value={form.gender || ""} onChange={handleChange}>
                                            <option value="">Select Gender</option>
                                            <option>Male</option>
                                            <option>Female</option>
                                            <option>Other</option>
                                        </select>
                                    </div>

                                    {/* Status */}
                                    <div className="col-md-6 mb-3">
                                        <label className="form-label">Status</label>
                                        <select className="form-select" name="status" value={form.status || ""} onChange={handleChange}>
                                            <option value="">Select Status</option>
                                            <option value="Active">Active</option>
                                            <option value="Inactive">Inactive</option>
                                        </select>
                                    </div>

                                    {/* Email — read-only */}
                                    <div className="col-md-6 mb-3">
                                        <label className="form-label">Email <span className="text-muted small">(Read Only)</span></label>
                                        <input type="email" className="form-control bg-light" value={form.email || user.email || ""} readOnly />
                                    </div>

                                    {/* Teacher ID — read-only */}
                                    <div className="col-md-6 mb-3">
                                        <label className="form-label">Teacher ID <span className="text-muted small">(Read Only)</span></label>
                                        <input type="text" className="form-control bg-light" value={form.teacherId || user.referenceId || ""} readOnly />
                                    </div>

                                    {/* Photo URL */}
                                    <div className="col-md-12 mb-3">
                                        <label className="form-label">Photo URL <span className="text-muted small">(optional)</span></label>
                                        <input
                                            type="text"
                                            className="form-control"
                                            name="photo"
                                            value={form.photo || ""}
                                            onChange={handleChange}
                                            placeholder="https://example.com/photo.jpg"
                                        />
                                    </div>
                                </div>

                                <div className="d-flex gap-2 mt-3">
                                    <button type="submit" className="btn btn-primary" disabled={saving}>
                                        {saving ? (
                                            <><span className="spinner-border spinner-border-sm me-2" role="status"></span>Saving...</>
                                        ) : (
                                            <><i className="bi bi-check-lg me-1"></i>Save Changes</>
                                        )}
                                    </button>
                                    <button
                                        type="button"
                                        className="btn btn-secondary"
                                        disabled={saving}
                                        onClick={() => { setEditMode(false); setForm({ ...profile }); setSaveError(null); }}
                                    >
                                        Cancel
                                    </button>
                                </div>
                            </form>
                        )}
                    </div>
                </div>
            )}
        </TeacherLayout>
    );
}

export default TeacherProfile;
