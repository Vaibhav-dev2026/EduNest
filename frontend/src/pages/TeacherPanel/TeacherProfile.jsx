import React, { useEffect, useState } from "react";
import TeacherLayout from "../../layouts/TeacherLayout";
import PageHeader from "../../components/common/PageHeader";
import Loader from "../../components/common/Loader";
import { getCurrentUser } from "../../services/authService";
import { getTeachers, updateTeacher } from "../../services/teacherService";

function TeacherProfile() {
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
        try {
            setLoading(true);
            const teachers = await getTeachers();
            const match = teachers.find(t =>
                t.teacherId === user.referenceId ||
                t.email === user.email
            );
            setProfile(match || null);
            if (match) setForm({ ...match });
        } catch (err) {
            setError("Failed to load profile. Please try again.");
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
            await loadProfile();
        } catch (err) {
            setSaveError("Failed to update profile. Please try again.");
        } finally {
            setSaving(false);
        }
    }

    return (
        <TeacherLayout>
            <PageHeader title="My Profile" subtitle="View and manage your teacher details" />

            {loading && <Loader text="Loading profile..." />}
            {error && <div className="alert alert-danger mt-4">{error}</div>}

            {!loading && !error && (
                <div className="card shadow-sm border-0 mt-4">
                    <div className="card-body p-4">
                        {successMsg && <div className="alert alert-success">{successMsg}</div>}
                        {saveError && <div className="alert alert-danger">{saveError}</div>}

                        <div className="d-flex justify-content-between align-items-center border-bottom pb-3 mb-4">
                            <h5 className="mb-0 fw-bold">Teacher Information</h5>
                            {profile && !editMode && (
                                <button
                                    className="btn btn-outline-primary btn-sm"
                                    onClick={() => { setEditMode(true); setSaveError(null); setSuccessMsg(null); }}
                                >
                                    <i className="bi bi-pencil me-1"></i> Edit Profile
                                </button>
                            )}
                        </div>

                        {!profile ? (
                            <div className="alert alert-warning">
                                No teacher profile found linked to your account. Please contact the Admin.
                            </div>
                        ) : !editMode ? (
                            <div className="row">
                                {[
                                    { label: "Teacher ID", value: profile.teacherId || user.referenceId },
                                    { label: "First Name", value: profile.firstName },
                                    { label: "Last Name", value: profile.lastName },
                                    { label: "Email", value: profile.email || user.email },
                                    { label: "Mobile", value: profile.mobile },
                                    { label: "Gender", value: profile.gender },
                                    { label: "Qualification", value: profile.qualification },
                                    { label: "Experience", value: profile.experience },
                                    { label: "Subject", value: profile.subject },
                                    { label: "Joining Date", value: profile.joiningDate },
                                ].map(({ label, value }) => (
                                    <div className="col-md-6 mb-3" key={label}>
                                        <label className="text-muted small">{label}</label>
                                        <div className="fw-semibold">{value || "N/A"}</div>
                                    </div>
                                ))}
                                <div className="col-md-6 mb-3">
                                    <label className="text-muted small">Status</label>
                                    <div>
                                        <span className={`badge ${profile.status === "Active" ? "bg-success" : "bg-danger"}`}>
                                            {profile.status || "N/A"}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <form onSubmit={handleSave}>
                                <div className="row">
                                    {[
                                        { label: "First Name", name: "firstName" },
                                        { label: "Last Name", name: "lastName" },
                                        { label: "Mobile", name: "mobile" },
                                        { label: "Qualification", name: "qualification" },
                                        { label: "Experience", name: "experience" },
                                        { label: "Subject", name: "subject" },
                                    ].map(({ label, name }) => (
                                        <div className="col-md-6 mb-3" key={name}>
                                            <label className="form-label">{label}</label>
                                            <input
                                                type="text"
                                                className="form-control"
                                                name={name}
                                                value={form[name] || ""}
                                                onChange={handleChange}
                                            />
                                        </div>
                                    ))}
                                    <div className="col-md-6 mb-3">
                                        <label className="form-label">Gender</label>
                                        <select className="form-select" name="gender" value={form.gender || ""} onChange={handleChange}>
                                            <option value="">Select Gender</option>
                                            <option>Male</option>
                                            <option>Female</option>
                                            <option>Other</option>
                                        </select>
                                    </div>
                                    <div className="col-md-6 mb-3">
                                        <label className="form-label">Email (Read Only)</label>
                                        <input type="email" className="form-control" value={form.email || ""} readOnly />
                                    </div>
                                </div>
                                <div className="d-flex gap-2 mt-3">
                                    <button type="submit" className="btn btn-primary" disabled={saving}>
                                        {saving ? "Saving..." : "Save Changes"}
                                    </button>
                                    <button type="button" className="btn btn-secondary" onClick={() => { setEditMode(false); setForm({ ...profile }); }}>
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
