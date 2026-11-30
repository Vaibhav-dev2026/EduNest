import React, { useEffect, useState, useCallback } from "react";
import TeacherLayout from "../../layouts/TeacherLayout";
import PageHeader from "../../components/common/PageHeader";
import SearchBox from "../../components/common/SearchBox";
import Table from "../../components/common/Table";
import Loader from "../../components/common/Loader";
import EmptyState from "../../components/common/EmptyState";
import { getStudents } from "../../services/studentService";
import { getBatches } from "../../services/batchService";
import { getTeachers } from "../../services/teacherService";
import { getCurrentUser } from "../../services/authService";
import { getFileUrl } from "../../services/api";

const PAGE_SIZE = 10;

function MyStudents() {
    const user = getCurrentUser() || {};
    const [search, setSearch] = useState("");
    const [students, setStudents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [sortField, setSortField] = useState("firstName");
    const [sortDir, setSortDir] = useState("asc");
    const [page, setPage] = useState(1);
    const [batchFilter, setBatchFilter] = useState("ALL");
    const [myBatches, setMyBatches] = useState([]);

    const loadStudents = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const [teachersData, batchesData, studentsData] = await Promise.all([
                getTeachers().catch(() => []),
                getBatches().catch(() => []),
                getStudents().catch(() => [])
            ]);

            // Identify current teacher
            const profile = (teachersData || []).find(t =>
                (user.referenceId && t.teacherId === user.referenceId) ||
                (user.email && t.email?.toLowerCase() === user.email.toLowerCase())
            );

            // Filter batches assigned to this teacher
            const assignedBatches = (batchesData || []).filter(b => {
                if (!profile) return true;
                if (profile.teacherId && b.teacherId === profile.teacherId) return true;
                if (profile.fullName && (b.teacherName || b.teacher)?.toLowerCase() === profile.fullName.toLowerCase()) return true;
                if (profile.name && (b.teacher || b.teacherName)?.toLowerCase() === profile.name.toLowerCase()) return true;
                if (user.email && b.teacherEmail?.toLowerCase() === user.email.toLowerCase()) return true;
                return false;
            });

            setMyBatches(assignedBatches);

            // Filter students: if teacher has specific batches, show students enrolled in those batches or courses
            let relevantStudents = studentsData || [];
            if (assignedBatches.length > 0) {
                const batchIdSet = new Set(assignedBatches.map(b => b.batchId).filter(Boolean));
                const batchNameSet = new Set(assignedBatches.map(b => (b.batchName || b.name || "").toLowerCase()).filter(Boolean));
                const courseIdSet = new Set(assignedBatches.map(b => b.courseId).filter(Boolean));

                const filtered = relevantStudents.filter(s => {
                    if (s.batchId && batchIdSet.has(s.batchId)) return true;
                    if (s.batch && batchNameSet.has(String(s.batch).toLowerCase())) return true;
                    if (s.batchName && batchNameSet.has(String(s.batchName).toLowerCase())) return true;
                    if (s.courseId && courseIdSet.has(s.courseId)) return true;
                    return false;
                });

                // If filtered found students, use them; otherwise keep all to prevent accidental empty state
                if (filtered.length > 0) {
                    relevantStudents = filtered;
                }
            }

            setStudents(relevantStudents);
        } catch (err) {
            setError("Failed to load students list.");
        } finally {
            setLoading(false);
        }
    }, [user.referenceId, user.email]);

    useEffect(() => {
        loadStudents();
    }, [loadStudents]);

    function handleSort(field) {
        if (sortField === field) {
            setSortDir(d => (d === "asc" ? "desc" : "asc"));
        } else {
            setSortField(field);
            setSortDir("asc");
        }
        setPage(1);
    }

    const SortIcon = ({ field }) => {
        if (sortField !== field) return <i className="bi bi-chevron-expand ms-1 text-muted small"></i>;
        return sortDir === "asc"
            ? <i className="bi bi-chevron-up ms-1 small"></i>
            : <i className="bi bi-chevron-down ms-1 small"></i>;
    };

    const filtered = students.filter(s => {
        if (batchFilter !== "ALL") {
            const matchesBatch = s.batchId === batchFilter ||
                (s.batchName && s.batchName.toLowerCase() === batchFilter.toLowerCase()) ||
                (s.batch && s.batch.toLowerCase() === batchFilter.toLowerCase());
            if (!matchesBatch) return false;
        }

        const full = `${s.firstName || ""} ${s.lastName || ""} ${s.studentId || ""} ${s.mobile || ""}`.toLowerCase();
        return full.includes(search.toLowerCase());
    });

    const sorted = [...filtered].sort((a, b) => {
        const aVal = (a[sortField] || "").toString().toLowerCase();
        const bVal = (b[sortField] || "").toString().toLowerCase();
        return sortDir === "asc" ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
    });

    const totalPages = Math.ceil(sorted.length / PAGE_SIZE);
    const paginated = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    return (
        <TeacherLayout>
            <PageHeader
                title="My Students"
                subtitle="Students enrolled in your assigned courses and batches"
            />
            <div className="card shadow-sm border-0 mt-4">
                <div className="card-body p-4">
                    <div className="d-flex flex-wrap justify-content-between align-items-center mb-3 gap-2">
                        <div className="d-flex flex-wrap gap-2 align-items-center flex-grow-1">
                            <SearchBox
                                value={search}
                                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                                placeholder="Search by name, ID or mobile..."
                            />
                            {myBatches.length > 0 && (
                                <select
                                    className="form-select form-select-sm"
                                    style={{ maxWidth: "220px" }}
                                    value={batchFilter}
                                    onChange={(e) => { setBatchFilter(e.target.value); setPage(1); }}
                                >
                                    <option value="ALL">All Assigned Batches</option>
                                    {myBatches.map(b => (
                                        <option key={b._id || b.batchId} value={b.batchId || b.batchName}>
                                            {b.batchName || b.batchId}
                                        </option>
                                    ))}
                                </select>
                            )}
                        </div>
                        <button className="btn btn-sm btn-outline-secondary" onClick={loadStudents}>
                            <i className="bi bi-arrow-clockwise me-1"></i> Refresh
                        </button>
                    </div>

                    {error && <div className="alert alert-danger">{error}</div>}

                    {loading ? (
                        <Loader text="Loading students..." />
                    ) : paginated.length === 0 ? (
                        <EmptyState title="No Students Found" icon="bi-people" />
                    ) : (
                        <>
                            <Table>
                                <thead>
                                    <tr>
                                        <th>#</th>
                                        <th style={{ cursor: "pointer" }} onClick={() => handleSort("studentId")}>
                                            Student ID <SortIcon field="studentId" />
                                        </th>
                                        <th style={{ cursor: "pointer" }} onClick={() => handleSort("firstName")}>
                                            Full Name <SortIcon field="firstName" />
                                        </th>
                                        <th style={{ cursor: "pointer" }} onClick={() => handleSort("courseId")}>
                                            Course <SortIcon field="courseId" />
                                        </th>
                                        <th style={{ cursor: "pointer" }} onClick={() => handleSort("batchId")}>
                                            Batch <SortIcon field="batchId" />
                                        </th>
                                        <th>Mobile</th>
                                        <th>Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {paginated.map((student, index) => {
                                        const photo = student.profilePhoto || student.photo;
                                        const initials = `${student.firstName?.[0] || 'S'}${student.lastName?.[0] || ''}`.toUpperCase();
                                        return (
                                            <tr key={student._id || index}>
                                                <td>{(page - 1) * PAGE_SIZE + index + 1}</td>
                                                <td>
                                                    <span className="badge bg-light text-dark font-monospace px-2 py-1 border">
                                                        {student.studentId || "—"}
                                                    </span>
                                                </td>
                                                <td>
                                                    <div className="d-flex align-items-center gap-2">
                                                        {photo ? (
                                                            <img
                                                                src={getFileUrl(photo)}
                                                                alt=""
                                                                className="rounded-circle object-fit-cover border"
                                                                style={{ width: "30px", height: "30px" }}
                                                            />
                                                        ) : (
                                                            <span
                                                                className="rounded-circle bg-primary bg-opacity-10 text-primary fw-bold d-inline-flex align-items-center justify-content-center small"
                                                                style={{ width: "30px", height: "30px", fontSize: "11px" }}
                                                            >
                                                                {initials}
                                                            </span>
                                                        )}
                                                        <span className="fw-semibold">
                                                            {student.firstName} {student.lastName}
                                                        </span>
                                                    </div>
                                                </td>
                                                <td>
                                                    <span className="badge badge-soft-info">
                                                        {student.courseName || student.course || student.courseId || "—"}
                                                    </span>
                                                </td>
                                                <td>{student.batchName || student.batch || student.batchId || "—"}</td>
                                                <td>{student.mobile || "—"}</td>
                                                <td>
                                                    <span className={`badge ${student.status === "Active" ? "bg-success" : "bg-secondary"}`}>
                                                        {student.status || "—"}
                                                    </span>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </Table>

                            {/* Pagination */}
                            {totalPages > 1 && (
                                <div className="d-flex justify-content-between align-items-center mt-3 flex-wrap gap-2">
                                    <small className="text-muted">
                                        Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, sorted.length)} of {sorted.length} students
                                    </small>
                                    <nav>
                                        <ul className="pagination pagination-sm mb-0">
                                            <li className={`page-item ${page === 1 ? "disabled" : ""}`}>
                                                <button className="page-link" onClick={() => setPage(p => p - 1)}>Prev</button>
                                            </li>
                                            {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
                                                <li key={p} className={`page-item ${p === page ? "active" : ""}`}>
                                                    <button className="page-link" onClick={() => setPage(p)}>{p}</button>
                                                </li>
                                            ))}
                                            <li className={`page-item ${page === totalPages ? "disabled" : ""}`}>
                                                <button className="page-link" onClick={() => setPage(p => p + 1)}>Next</button>
                                            </li>
                                        </ul>
                                    </nav>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>
        </TeacherLayout>
    );
}

export default MyStudents;
