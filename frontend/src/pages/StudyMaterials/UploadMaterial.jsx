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
import { getCurrentUser } from "../../services/authService";

function UploadMaterial() {

    const navigate = useNavigate();

    // The currently logged-in user (Admin or Teacher). Used to auto-assign
    // the teacher on upload when a Teacher is uploading their own material.
    const currentUser = getCurrentUser() || {};
    const isTeacherRole = currentUser.role === "teacher";

    const [teachers, setTeachers] = useState([]);
    const [courses, setCourses] = useState([]);
    const [batches, setBatches] = useState([]);

    const [material, setMaterial] = useState({

        title: "",
        subject: "",
        course: "",
        batch: "",
        // Teacher is auto-filled below (via effect) when the logged-in user is a Teacher.
        teacher: isTeacherRole ? (currentUser.referenceId || "") : "",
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

            // If a Teacher is logged in, always keep their own teacherId locked in,
            // even if dropdown data loads after initial state was set.
            if (isTeacherRole && currentUser.referenceId) {
                setMaterial((previous) => ({
                    ...previous,
                    teacher: currentUser.referenceId
                }));
            }
        }

        catch (error) {

            console.log(error);

        }

    }

    const handleChange = (event) => {

        const { name, value, files } = event.target;

        // Teacher field cannot be changed manually when logged in as a Teacher.
        if (name === "teacher" && isTeacherRole) {
            return;
        }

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

        // Teacher is only manually required for Admin uploads — a logged-in
        // Teacher already has it auto-assigned.
        if (!isTeacherRole && material.teacher === "") {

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

            // Only raw IDs are sent to the backend. The backend is the single
            // source of truth for resolving readable names (teacher, course,
            // batch) and for building `uploadedBy` — this keeps the saved
            // data consistent no matter who uploads or how names change later.
            const payload = {

                title: material.title,
                subject: material.subject,
                courseId: material.course,
                batchId: material.batch,
                teacherId: isTeacherRole ? currentUser.referenceId : material.teacher,
                materialType: material.materialType,
                fileName: material.file ? material.file.name : "",
                fileUrl: material.file ? material.file.name : "",
                description: material.description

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

    // Read-only display name for the auto-assigned teacher (Teacher role only)
    const loggedInTeacherName = currentUser.fullName
        || `${currentUser.firstName || ""} ${currentUser.lastName || ""}`.trim()
        || "You";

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
                                        <option key={c._id} value={c._id}>
                                            {c.courseName || c.name || c.courseId}
                                        </option>
                                    ))}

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
                                        <option key={b._id} value={b._id}>
                                            {b.batchName || b.name || b.batchId}
                                        </option>
                                    ))}

                                </select>

                                {errors.batch && <small className="text-danger">{errors.batch}</small>}

                            </div>

                            <div className="col-md-6 mb-3">

                                <label className="form-label">

                                    Teacher

                                </label>

                                {

                                    isTeacherRole ? (

                                        // Auto-assigned & locked — the logged-in Teacher uploads under their own name.
                                        <Input

                                            type="text"

                                            name="teacherDisplay"

                                            value={loggedInTeacherName}

                                            onChange={() => {}}

                                            disabled

                                        />

                                    ) : (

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

                                    )

                                }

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

                                {errors.file && <small className="text-danger">{errors.file}</small>}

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