import React, { useEffect, useState } from "react";
import StudentLayout from "../../layouts/StudentLayout";
import PageHeader from "../../components/common/PageHeader";
import Loader from "../../components/common/Loader";
import { getCurrentUser } from "../../services/authService";
import { getStudents } from "../../services/studentService";
import ProfilePhotoUpload from "../../components/common/ProfilePhotoUpload";

function StudentProfile() {
    const user = getCurrentUser() || {};
    const [studentProfile, setStudentProfile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        loadProfile();
    }, []);

    async function loadProfile() {
        try {
            setLoading(true);
            const students = await getStudents();
            // Try matching by referenceId first, then fallback to email or name
            const matchingStudent = students.find(s => 
                s.studentId === user.referenceId || 
                s.email === user.email ||
                (s.firstName === user.firstName && s.lastName === user.lastName)
            );
            setStudentProfile(matchingStudent);
        } catch (err) {
            setError("Failed to load profile data.");
        } finally {
            setLoading(false);
        }
    }

    return (
        <StudentLayout>
            <PageHeader title="My Profile" subtitle="View and manage your student details" />
            
            {loading && <Loader text="Loading profile..." />}
            {error && <div className="alert alert-danger mt-4">{error}</div>}
            
            {!loading && !error && (
                <div className="card shadow-sm border-0 mt-4">
                    <div className="card-body p-4">
                        <div className="mb-4">
                            <ProfilePhotoUpload fallbackUrl={studentProfile?.photo} />
                        </div>
                        <h5 className="mb-3 border-bottom pb-2">Student Information</h5>
                        <div className="row">
                            <div className="col-md-6 mb-3">
                                <label className="text-muted small">Student ID</label>
                                <div className="fw-semibold">{studentProfile?.studentId || user.referenceId || "N/A"}</div>
                            </div>
                            <div className="col-md-6 mb-3">
                                <label className="text-muted small">Full Name</label>
                                <div className="fw-semibold">
                                    {studentProfile ? `${studentProfile.firstName} ${studentProfile.lastName}` : (user.fullName || "N/A")}
                                </div>
                            </div>
                            <div className="col-md-6 mb-3">
                                <label className="text-muted small">Mobile</label>
                                <div className="fw-semibold">{studentProfile?.mobile || user.mobile || "N/A"}</div>
                            </div>
                            <div className="col-md-6 mb-3">
                                <label className="text-muted small">Email Address</label>
                                <div className="fw-semibold">{studentProfile?.email || user.email || "N/A"}</div>
                            </div>
                            <div className="col-md-6 mb-3">
                                <label className="text-muted small">Course</label>
                                <div className="fw-semibold">{studentProfile?.courseId || "N/A"}</div>
                            </div>
                            <div className="col-md-6 mb-3">
                                <label className="text-muted small">Batch</label>
                                <div className="fw-semibold">{studentProfile?.batchId || "N/A"}</div>
                            </div>
                            <div className="col-md-6 mb-3">
                                <label className="text-muted small">Joining Date</label>
                                <div className="fw-semibold">{studentProfile?.joiningDate || "N/A"}</div>
                            </div>
                            <div className="col-md-6 mb-3">
                                <label className="text-muted small">Status</label>
                                <div>
                                    <span className={`badge ${studentProfile?.status === 'Active' || user.status === 'Active' ? 'bg-success' : 'bg-danger'}`}>
                                        {studentProfile?.status || user.status || "N/A"}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </StudentLayout>
    );
}

export default StudentProfile;
