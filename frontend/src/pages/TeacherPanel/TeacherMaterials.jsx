import React, { useEffect, useState } from "react";
import TeacherLayout from "../../layouts/TeacherLayout";
import PageHeader from "../../components/common/PageHeader";
import Table from "../../components/common/Table";
import Loader from "../../components/common/Loader";
import EmptyState from "../../components/common/EmptyState";
import SearchBox from "../../components/common/SearchBox";
import { getCurrentUser } from "../../services/authService";
import { getMaterials, addMaterial, deleteMaterial } from "../../services/materialService";
import { getCourses } from "../../services/courseService";
import { getBatches } from "../../services/batchService";

const EMPTY_FORM = { title: "", subject: "", courseId: "", courseName: "", batchId: "", batchName: "", materialType: "Document", description: "", fileUrl: "", uploadDate: "" };

function TeacherMaterials() {
    const user = getCurrentUser() || {};
    const teacherName = `${user.firstName || ""} ${user.lastName || ""}`.trim() || user.fullName || user.name || user.email || "Teacher";
    const teacherId = user.referenceId || user.teacherId || user._id || "";

    const [materials, setMaterials] = useState([]);
    const [courses, setCourses] = useState([]);
    const [batches, setBatches] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [search, setSearch] = useState("");
    const [showForm, setShowForm] = useState(false);
    const [form, setForm] = useState(EMPTY_FORM);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState(null);
    const [formSuccess, setFormSuccess] = useState(null);

    useEffect(() => {
        loadMaterials();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    async function loadMaterials() {
        setLoading(true);
        setError(null);
        try {
            const [materialsData, coursesData, batchesData] = await Promise.all([
                getMaterials(),
                getCourses().catch(() => []),
                getBatches().catch(() => [])
            ]);
            setMaterials(materialsData);
            setCourses(coursesData);
            setBatches(batchesData);
        } catch (err) {
            setError("Failed to load study materials.");
        } finally {
            setLoading(false);
        }
    }

    function handleChange(e) {
        const { name, value } = e.target;
        setForm(prev => ({ ...prev, [name]: value }));
    }

    function openAddForm() {
        setForm({ ...EMPTY_FORM, uploadDate: new Date().toISOString().split("T")[0] });
        setFormError(null);
        setFormSuccess(null);
        setShowForm(true);
    }

    function cancelForm() {
        setShowForm(false);
        setForm(EMPTY_FORM);
    }

    async function handleSubmit(e) {
        e.preventDefault();
        if (!form.title.trim() || !form.subject.trim()) {
            setFormError("Title and Subject are required.");
            return;
        }
        setSaving(true);
        setFormError(null);
        setFormSuccess(null);
        try {
            const selectedCourse = courses.find(c => c.courseCode === form.courseId || c._id === form.courseId);
            const selectedBatch = batches.find(b => b.batchCode === form.batchId || b._id === form.batchId);
            
            const materialData = {
                ...form,
                courseId: form.courseId,
                courseName: selectedCourse ? selectedCourse.courseName : form.courseName,
                course: selectedCourse ? selectedCourse.courseName : (form.courseName || form.course),
                batchId: form.batchId,
                batchName: selectedBatch ? selectedBatch.batchName : form.batchName,
                batch: selectedBatch ? selectedBatch.batchName : (form.batchName || form.batch),
                teacherId: teacherId,
                teacher: teacherName,
                uploadedBy: teacherName,
                status: "Active",
            };
            await addMaterial(materialData);
            setFormSuccess("Material uploaded successfully!");
            await loadMaterials();
            setTimeout(() => { setShowForm(false); setFormSuccess(null); }, 1200);
        } catch (err) {
            setFormError("Failed to upload material. Please try again.");
        } finally {
            setSaving(false);
        }
    }

    async function handleDelete(id) {
        if (!window.confirm("Are you sure you want to delete this material?")) return;
        try {
            await deleteMaterial(id);
            await loadMaterials();
        } catch (err) {
            setError("Failed to delete material.");
        }
    }

    const filtered = materials.filter(m => {
        const val = `${m.title || ""} ${m.subject || ""} ${m.uploadedBy || m.teacher || ""} ${m.courseName || m.course || ""} ${m.batchName || m.batch || ""}`.toLowerCase();
        return val.includes(search.toLowerCase());
    });

    const formatDate = (dateStr, formattedFallback) => {
        if (formattedFallback && formattedFallback !== "Not Available") return formattedFallback;
        if (!dateStr) return "Not Available";
        const dateObj = new Date(dateStr);
        if (isNaN(dateObj.getTime())) return dateStr;
        return dateObj.toLocaleDateString("en-GB"); // DD/MM/YYYY
    };

    return (
        <TeacherLayout>
            <PageHeader title="Study Materials" subtitle="Upload and manage study resources" />

            {/* Upload Form */}
            {showForm && (
                <div className="card shadow-sm border-0 mt-4 mb-4">
                    <div className="card-body p-4">
                        <h6 className="fw-bold mb-3 border-bottom pb-2">Upload New Material</h6>
                        {formError && <div className="alert alert-danger">{formError}</div>}
                        {formSuccess && <div className="alert alert-success">{formSuccess}</div>}
                        <form onSubmit={handleSubmit}>
                            <div className="row">
                                <div className="col-md-6 mb-3">
                                    <label className="form-label">Title <span className="text-danger">*</span></label>
                                    <input type="text" className="form-control" name="title" value={form.title} onChange={handleChange} placeholder="e.g. Introduction to React" />
                                </div>
                                <div className="col-md-6 mb-3">
                                    <label className="form-label">Subject <span className="text-danger">*</span></label>
                                    <input type="text" className="form-control" name="subject" value={form.subject} onChange={handleChange} placeholder="e.g. React JS" />
                                </div>
                                <div className="col-md-6 mb-3">
                                    <label className="form-label">Course</label>
                                    <select className="form-select" name="courseId" value={form.courseId} onChange={handleChange}>
                                        <option value="">Select Course</option>
                                        {courses.map(c => (
                                            <option key={c._id} value={c.courseCode || c._id}>{c.courseName}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="col-md-6 mb-3">
                                    <label className="form-label">Batch</label>
                                    <select className="form-select" name="batchId" value={form.batchId} onChange={handleChange}>
                                        <option value="">Select Batch</option>
                                        {batches.map(b => (
                                            <option key={b._id} value={b.batchCode || b._id}>{b.batchName}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="col-md-6 mb-3">
                                    <label className="form-label">Material Type</label>
                                    <select className="form-select" name="materialType" value={form.materialType} onChange={handleChange}>
                                        <option value="Document">Document</option>
                                        <option value="Video">Video</option>
                                        <option value="PDF">PDF</option>
                                        <option value="Link">Link</option>
                                    </select>
                                </div>
                                <div className="col-md-6 mb-3">
                                    <label className="form-label">Upload Date</label>
                                    <input type="date" className="form-control" name="uploadDate" value={form.uploadDate} onChange={handleChange} />
                                </div>
                                <div className="col-md-6 mb-3">
                                    <label className="form-label">File URL / Link</label>
                                    <input type="text" className="form-control" name="fileUrl" value={form.fileUrl} onChange={handleChange} placeholder="https://drive.google.com/..." />
                                </div>
                                <div className="col-12 mb-3">
                                    <label className="form-label">Description</label>
                                    <textarea className="form-control" rows="3" name="description" value={form.description} onChange={handleChange} placeholder="Brief description of the material"></textarea>
                                </div>
                            </div>
                            <div className="d-flex gap-2">
                                <button type="submit" className="btn btn-primary" disabled={saving}>
                                    {saving ? "Uploading..." : "Upload Material"}
                                </button>
                                <button type="button" className="btn btn-secondary" onClick={cancelForm}>Cancel</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Materials Table */}
            <div className="card shadow-sm border-0 mt-4">
                <div className="card-body p-4">
                    <div className="d-flex flex-wrap justify-content-between align-items-center mb-3 gap-2">
                        <SearchBox value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by title or subject..." />
                        <div className="d-flex gap-2">
                            <button className="btn btn-sm btn-outline-secondary" onClick={loadMaterials}>
                                <i className="bi bi-arrow-clockwise"></i>
                            </button>
                            {!showForm && (
                                <button className="btn btn-sm btn-primary" onClick={openAddForm}>
                                    <i className="bi bi-upload me-1"></i> Upload Material
                                </button>
                            )}
                        </div>
                    </div>

                    {error && <div className="alert alert-danger">{error}</div>}

                    {loading ? <Loader text="Loading materials..." /> : filtered.length === 0 ? (
                        <EmptyState title="No Study Materials" icon="bi-file-earmark-text" />
                    ) : (
                        <Table>
                            <thead>
                                <tr>
                                    <th>#</th>
                                    <th>Title</th>
                                    <th>Subject</th>
                                    <th>Course</th>
                                    <th>Batch</th>
                                    <th>Type</th>
                                    <th>Uploaded By</th>
                                    <th>Upload Date</th>
                                    <th>File</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filtered.map((item, idx) => (
                                    <tr key={item._id || idx}>
                                        <td>{idx + 1}</td>
                                        <td className="fw-semibold">{item.title || "Not Available"}</td>
                                        <td>{item.subject || "Not Available"}</td>
                                        <td>{item.courseName || item.course || "Not Available"}</td>
                                        <td>{item.batchName || item.batch || "Not Available"}</td>
                                        <td>{item.materialType || "Not Available"}</td>
                                        <td>{item.uploadedBy || item.teacherName || item.teacher || "Not Available"}</td>
                                        <td>{formatDate(item.uploadDate || item.date, item.uploadDateFormatted)}</td>
                                        <td>
                                            {item.fileUrl || item.link ? (
                                                <a href={item.fileUrl || item.link} target="_blank" rel="noreferrer" className="btn btn-sm btn-outline-primary">
                                                    <i className="bi bi-download me-1"></i>Download
                                                </a>
                                            ) : (
                                                <span className="text-muted small">No File</span>
                                            )}
                                        </td>
                                        <td>
                                            <button
                                                className="btn btn-sm btn-outline-danger"
                                                onClick={() => handleDelete(item._id)}
                                                title="Delete Material"
                                            >
                                                <i className="bi bi-trash"></i>
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </Table>
                    )}
                </div>

            </div>
        </TeacherLayout>
    );
}

export default TeacherMaterials;
