import React, { useEffect, useState } from "react";
import StudentLayout from "../../layouts/StudentLayout";
import PageHeader from "../../components/common/PageHeader";
import Table from "../../components/common/Table";
import Loader from "../../components/common/Loader";
import EmptyState from "../../components/common/EmptyState";
import { getMaterials } from "../../services/materialService";
import { getTeachers } from "../../services/teacherService";
import { getCourses } from "../../services/courseService";
import { getBatches } from "../../services/batchService";

function StudentMaterials() {
    const [materials, setMaterials] = useState([]);
    const [teachersMap, setTeachersMap] = useState({});
    const [coursesMap, setCoursesMap] = useState({});
    const [batchesMap, setBatchesMap] = useState({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        loadMaterials();
    }, []);

    async function loadMaterials() {
        try {
            setLoading(true);
            const [data, teacherData, courseData, batchData] = await Promise.all([
                getMaterials().catch(() => []),
                getTeachers().catch(() => []),
                getCourses().catch(() => []),
                getBatches().catch(() => [])
            ]);

            const tMap = {};
            (teacherData || []).forEach(t => {
                const fullName = `${t.firstName || ""} ${t.lastName || ""}`.trim() || t.fullName;
                if (t.teacherId) tMap[t.teacherId] = fullName;
                if (t._id) tMap[t._id] = fullName;
            });

            const cMap = {};
            (courseData || []).forEach(c => {
                const name = c.courseName || c.name;
                if (c.courseId) cMap[c.courseId] = name;
                if (c._id) cMap[c._id] = name;
            });

            const bMap = {};
            (batchData || []).forEach(b => {
                const name = b.batchName || b.name;
                if (b.batchId) bMap[b.batchId] = name;
                if (b._id) bMap[b._id] = name;
            });

            setTeachersMap(tMap);
            setCoursesMap(cMap);
            setBatchesMap(bMap);
            setMaterials((data || []).filter(m => m.status !== 'Inactive'));
        } catch (err) {
            setError("Failed to load materials.");
        } finally {
            setLoading(false);
        }
    }

    const resolveTeacherName = (item) => {
        return item.uploadedBy || item.teacherName || teachersMap[item.teacher] || teachersMap[item.teacherId] || item.teacher || "Admin";
    };

    const resolveCourseName = (item) => {
        return coursesMap[item.course] || coursesMap[item.courseId] || item.course || "General";
    };

    const resolveBatchName = (item) => {
        return batchesMap[item.batch] || batchesMap[item.batchId] || item.batch || "All Batches";
    };

    return (
        <StudentLayout>
            <PageHeader title="Study Materials" subtitle="Access course resources and notes" />
            
            {loading && <Loader text="Loading study materials..." />}
            {error && <div className="alert alert-danger mt-4">{error}</div>}
            
            {!loading && !error && (
                <div className="card shadow-sm border-0 mt-4">
                    <div className="card-body p-4">
                        {materials.length === 0 ? (
                            <EmptyState title="No Study Materials" icon="bi-file-earmark-text" />
                        ) : (
                            <Table>
                                <thead>
                                    <tr>
                                        <th>Title</th>
                                        <th>Subject</th>
                                        <th>Course</th>
                                        <th>Batch</th>
                                        <th>Uploaded By</th>
                                        <th>Type</th>
                                        <th>Upload Date</th>
                                        <th>Description</th>
                                        <th>Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {materials.map((item, idx) => {
                                        const teacherName = resolveTeacherName(item);
                                        const courseName = resolveCourseName(item);
                                        const batchName = resolveBatchName(item);
                                        const matType = item.materialType || item.type || "PDF";
                                        return (
                                            <tr key={item._id || idx}>
                                                <td className="fw-medium text-dark">{item.title}</td>
                                                <td>{item.subject || "—"}</td>
                                                <td>{courseName}</td>
                                                <td>{batchName}</td>
                                                <td className="fw-medium">{teacherName}</td>
                                                <td>
                                                    <span className="badge bg-secondary">{matType}</span>
                                                </td>
                                                <td>{item.uploadDate || item.date || "—"}</td>
                                                <td style={{ maxWidth: "200px" }} className="text-truncate" title={item.description || ""}>
                                                    {item.description || "—"}
                                                </td>
                                                <td>
                                                    {item.fileUrl || item.link || item.fileName ? (
                                                        <a href={item.fileUrl || item.link || "#"} target="_blank" rel="noreferrer" className="btn btn-sm btn-primary">
                                                            <i className="bi bi-download me-1"></i> Download
                                                        </a>
                                                    ) : (
                                                        <span className="text-muted small">No File</span>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </Table>
                        )}
                    </div>
                </div>
            )}
        </StudentLayout>
    );
}

export default StudentMaterials;
