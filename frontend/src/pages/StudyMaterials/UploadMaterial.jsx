import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import AdminLayout from "../../layouts/AdminLayout";
import PageHeader from "../../components/common/PageHeader";
import Button from "../../components/common/Button";
import Input from "../../components/common/Input";

import { addMaterial } from "../../services/materialService";
import { getTeachers } from "../../services/teacherService";
import { getCourses } from "../../services/courseService";
import { getBatches } from "../../services/batchService";

function UploadMaterial() {

    const navigate = useNavigate();

    const [teachers, setTeachers] = useState([]);
    const [courses, setCourses] = useState([]);
    const [batches, setBatches] = useState([]);

    const [material, setMaterial] = useState({

        title: "",
        subject: "",
        course: "",
        batch: "",
        teacher: "",
        materialType: "PDF",
        file: null,
        description: ""

    });

    const [errors, setErrors] = useState({});
    const [isSaving, setIsSaving] = useState(false);
    const [apiError, setApiError] = useState("");
    const [apiSuccess, setApiSuccess] = useState("");

    useEffect(() => {

        loadDropdownData();

    }, []);

    async function loadDropdownData() {

        try {
            const [teacherData, courseData, batchData] = await Promise.all([
                getTeachers().catch(() => []),
                getCourses().catch(() => []),
                getBatches().catch(() => [])
            ]);

            setTeachers(teacherData || []);
            setCourses(courseData || []);
            setBatches(batchData || []);
        }

        catch (error) {

            console.log(error);

        }

    }

    const handleChange = (event) => {

        const { name, value, files } = event.target;

        setMaterial((previous) => ({

            ...previous,

            [name]: files ? files[0] : value

        }));

    };

    function validateForm() {

        let validationErrors = {};

        if (material.title.trim() === "") {

            validationErrors.title = "Material Title is required";

        }

        if (material.course === "") {

            validationErrors.course = "Please Select Course";

        }

        if (material.batch === "") {

            validationErrors.batch = "Please Select Batch";

        }

        if (material.teacher === "") {

            validationErrors.teacher = "Please Select Teacher";

        }

        if (!material.file) {

            validationErrors.file = "Please Upload File";

        }

        setErrors(validationErrors);

        return Object.keys(validationErrors).length === 0;

    }

    async function handleSubmit(event) {

        event.preventDefault();

        if (!validateForm()) {

            return;

        }

        setIsSaving(true);

        try {

            const selectedTeacher = teachers.find(t => t.teacherId === material.teacher || t._id === material.teacher);
            const teacherName = selectedTeacher ? `${selectedTeacher.firstName} ${selectedTeacher.lastName}` : (material.teacher || "Admin");

            const selectedCourse = courses.find(c => c._id === material.course || c.courseName === material.course);
            const courseName = selectedCourse ? (selectedCourse.courseName || selectedCourse.name) : material.course;

            const selectedBatch = batches.find(b => b._id === material.batch || b.batchName === material.batch);
            const batchName = selectedBatch ? (selectedBatch.batchName || selectedBatch.name) : material.batch;

            const payload = {

                title: material.title,
                subject: material.subject || courseName || "General",
                course: courseName,
                batch: batchName,
                teacher: teacherName,
                teacherId: material.teacher,
                teacherName: teacherName,
                materialType: material.materialType,
                type: material.materialType,
                fileName: material.file ? material.file.name : "",
                fileUrl: material.file ? material.file.name : "",
                description: material.description,
                uploadDate: new Date().toLocaleDateString("en-IN"),
                uploadedBy: teacherName,
                status: "Active"

            };

            await addMaterial(payload);

            setApiSuccess("Material Uploaded Successfully");

            setTimeout(() => {

                navigate("/materials");

            }, 1200);

        }

        catch (error) {

            console.log(error);

            setApiError(error.message || "Upload Failed");

        }

        finally {

            setIsSaving(false);

        }

    }

    return (

        <AdminLayout>

            <PageHeader

                title="Upload Study Material"

                subtitle="Upload Notes, PDFs and Study Resources"

            />

            <div className="card shadow-sm">

                <div className="card-body">

                    {

                        apiError &&

                        <div className="alert alert-danger">

                            {apiError}

                        </div>

                    }

                    {

                        apiSuccess &&

                        <div className="alert alert-success">

                            {apiSuccess}

                        </div>

                    }

                    <form onSubmit={handleSubmit}>

                        <div className="row">

                            <div className="col-md-6 mb-3">

                                <label className="form-label">

                                    Material Title

                                </label>

                                <Input

                                    type="text"

                                    name="title"

                                    value={material.title}

                                    onChange={handleChange}

                                />

                                {

                                    errors.title &&

                                    <small className="text-danger">

                                        {errors.title}

                                    </small>

                                }

                            </div>

                            <div className="col-md-6 mb-3">

                                <label className="form-label">

                                    Subject

                                </label>

                                <Input

                                    type="text"

                                    name="subject"

                                    value={material.subject}

                                    onChange={handleChange}

                                    placeholder="Enter Subject (e.g. React Components)"

                                />

                            </div>

                            <div className="col-md-6 mb-3">

                                <label className="form-label">

                                    Course

                                </label>

                                <select

                                    className="form-select"

                                    name="course"

                                    value={material.course}

                                    onChange={handleChange}

                                >

                                    <option value="">

                                        Select Course

                                    </option>

                                    {courses.map((c) => (
                                        <option key={c._id || c.courseId} value={c.courseName || c.name || c.courseId}>
                                            {c.courseName || c.name || c.courseId}
                                        </option>
                                    ))}

                                    <option value="React JS">React JS</option>

                                    <option value="MERN Stack">MERN Stack</option>

                                    <option value="PHP & MySQL">PHP & MySQL</option>

                                    <option value="Java Programming">Java Programming</option>

                                    <option value="Python Programming">Python Programming</option>

                                </select>

                                {errors.course && <small className="text-danger">{errors.course}</small>}

                            </div>

                            <div className="col-md-6 mb-3">

                                <label className="form-label">

                                    Batch

                                </label>

                                <select

                                    className="form-select"

                                    name="batch"

                                    value={material.batch}

                                    onChange={handleChange}

                                >

                                    <option value="">

                                        Select Batch

                                    </option>

                                    {batches.map((b) => (
                                        <option key={b._id || b.batchId} value={b.batchName || b.name || b.batchId}>
                                            {b.batchName || b.name || b.batchId}
                                        </option>
                                    ))}

                                    <option value="Morning">Morning</option>

                                    <option value="Evening">Evening</option>

                                    <option value="Weekend">Weekend</option>

                                </select>

                                {errors.batch && <small className="text-danger">{errors.batch}</small>}

                            </div>

                            <div className="col-md-6 mb-3">

                                <label className="form-label">

                                    Teacher

                                </label>

                                <select

                                    className="form-select"

                                    name="teacher"

                                    value={material.teacher}

                                    onChange={handleChange}

                                >

                                    <option value="">

                                        Select Teacher

                                    </option>

                                    {

                                        teachers.map((teacher) => (

                                            <option

                                                key={teacher._id}

                                                value={teacher.teacherId}

                                            >

                                                {teacher.firstName} {teacher.lastName}

                                            </option>

                                        ))

                                    }

                                </select>

                                {

                                    errors.teacher &&

                                    <small className="text-danger">

                                        {errors.teacher}

                                    </small>

                                }

                            </div>

                            <div className="col-md-6 mb-3">

                                <label className="form-label">

                                    Material Type

                                </label>

                                <select

                                    className="form-select"

                                    name="materialType"

                                    value={material.materialType}

                                    onChange={handleChange}

                                >

                                    <option>PDF</option>

                                    <option>DOCX</option>

                                    <option>PPT</option>

                                    <option>ZIP</option>

                                    <option>Video</option>

                                </select>

                            </div>

                            <div className="col-md-6 mb-3">

                                <label className="form-label">

                                    Upload File

                                </label>

                                <input

                                    type="file"

                                    className="form-control"

                                    name="file"

                                    onChange={handleChange}

                                />

                            </div>

                            <div className="col-12 mb-3">

                                <label className="form-label">

                                    Description

                                </label>

                                <textarea

                                    className="form-control"

                                    rows="4"

                                    name="description"

                                    value={material.description}

                                    onChange={handleChange}

                                />

                            </div>

                        </div>

                        <div className="d-grid">

                            <Button

                                type="submit"

                                text={

                                    isSaving

                                        ? "Uploading..."

                                        : "Upload Material"

                                }

                                className="btn btn-primary"

                            />

                        </div>

                    </form>

                </div>

            </div>

        </AdminLayout>

    );

}

export default UploadMaterial;