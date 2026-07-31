import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";

import AdminLayout from "../../layouts/AdminLayout";
import PageHeader from "../../components/common/PageHeader";
import Button from "../../components/common/Button";
import Input from "../../components/common/Input";

import { getFeeById, updateFee } from "../../services/feeService";
import { getStudents } from "../../services/studentService";
import { getCourses } from "../../services/courseService";
import { getBatches } from "../../services/batchService";

function EditFee() {
    const navigate = useNavigate();
    const { id } = useParams();

    const [studentsList, setStudentsList] = useState([]);
    const [coursesList, setCoursesList] = useState([]);
    const [batchesList, setBatchesList] = useState([]);

    const [fee, setFee] = useState({
        receiptNo: "",
        student: "",
        studentId: "",
        studentName: "",
        course: "",
        batch: "",
        totalFee: "",
        paidFee: "",
        dueFee: 0,
        paymentDate: "",
        paymentMode: "Cash",
        transactionId: "",
        remarks: ""
    });

    const [isSaving, setIsSaving] = useState(false);
    const [apiError, setApiError] = useState(null);
    const [apiSuccess, setApiSuccess] = useState(null);

    useEffect(() => {
        async function loadFeeAndDropdowns() {
            try {
                const [data, sData, cData, bData] = await Promise.all([
                    getFeeById(id),
                    getStudents().catch(() => []),
                    getCourses().catch(() => []),
                    getBatches().catch(() => [])
                ]);

                if (data) {
                    const total = Math.max(0, Number(data.totalFee) || 0);
                    const paid = Math.max(0, Number(data.paidFee) || 0);
                    const due = Math.max(0, total - paid);
                    setFee({ ...data, totalFee: total, paidFee: paid, dueFee: due });
                }
                setStudentsList(sData || []);
                setCoursesList(cData || []);
                setBatchesList(bData || []);
            } catch (error) {
                console.log(error);
                setApiError("Failed to load fee record.");
            }
        }
        loadFeeAndDropdowns();
    }, [id]);

    const handleChange = (event) => {
        const { name, value } = event.target;
        let updatedFee = { ...fee, [name]: value };

        if (name === "student") {
            const selectedStudent = studentsList.find(
                s => s._id === value || s.studentId === value || `${s.firstName} ${s.lastName}` === value
            );

            if (selectedStudent) {
                const sName = `${selectedStudent.firstName || ""} ${selectedStudent.lastName || ""}`.trim() || selectedStudent.studentName;
                const sCourse = selectedStudent.courseId || selectedStudent.courseName || selectedStudent.course || "";
                const sBatch = selectedStudent.batchId || selectedStudent.batchName || selectedStudent.batch || "";

                updatedFee.student = sName;
                updatedFee.studentName = sName;
                updatedFee.studentId = selectedStudent.studentId || selectedStudent._id;
                updatedFee.course = sCourse;
                updatedFee.batch = sBatch;
            }
        }

        const total = Math.max(0, Number(name === "totalFee" ? value : updatedFee.totalFee) || 0);
        const paid = Math.max(0, Number(name === "paidFee" ? value : updatedFee.paidFee) || 0);
        updatedFee.dueFee = Math.max(0, total - paid);

        setFee(updatedFee);
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setApiError(null);
        setApiSuccess(null);
        setIsSaving(true);
        try {
            await updateFee(id, fee);
            setApiSuccess("Fee Record Updated Successfully");
            setTimeout(() => navigate("/fees"), 1500);
        } catch (error) {
            console.log(error);
            setApiError(error.message || "Failed To Update Fee");
            setIsSaving(false);
        }
    };

    return (
        <AdminLayout>
            <PageHeader title="Edit Fee" subtitle="Update Fee Record" />
            <div className="card shadow-sm">
                <div className="card-body">
                    {apiError && <div className="alert alert-danger">{apiError}</div>}
                    {apiSuccess && <div className="alert alert-success">{apiSuccess}</div>}
                    <form onSubmit={handleSubmit}>
                        <div className="row">

                            <div className="col-md-6 mb-3">
                                <label className="form-label">Receipt Number</label>
                                <Input type="text" name="receiptNo" value={fee.receiptNo} readOnly />
                            </div>

                            <div className="col-md-6 mb-3">
                                <label className="form-label">Student</label>
                                <select className="form-select" name="student" value={fee.student} onChange={handleChange}>
                                    <option value="">Select Student</option>
                                    {studentsList.map((s) => {
                                        const name = `${s.firstName || ""} ${s.lastName || ""}`.trim() || s.studentName;
                                        const sId = s.studentId ? ` (${s.studentId})` : "";
                                        return (
                                            <option key={s._id || s.studentId} value={name}>
                                                {name}{sId}
                                            </option>
                                        );
                                    })}
                                </select>
                            </div>

                            <div className="col-md-6 mb-3">
                                <label className="form-label">Course</label>
                                <Input type="text" name="course" value={fee.course} onChange={handleChange} placeholder="Course Name" />
                            </div>

                            <div className="col-md-6 mb-3">
                                <label className="form-label">Total Fee</label>
                                <Input type="number" name="totalFee" value={fee.totalFee} onChange={handleChange} />
                            </div>

                            <div className="col-md-6 mb-3">
                                <label className="form-label">Paid Fee</label>
                                <Input type="number" name="paidFee" value={fee.paidFee} onChange={handleChange} />
                            </div>

                            <div className="col-md-6 mb-3">
                                <label className="form-label">Due Fee</label>
                                <Input type="number" name="dueFee" value={fee.dueFee} readOnly />
                            </div>

                            <div className="col-md-6 mb-3">
                                <label className="form-label">Payment Date</label>
                                <Input type="date" name="paymentDate" value={fee.paymentDate} onChange={handleChange} />
                            </div>

                            <div className="col-md-6 mb-3">
                                <label className="form-label">Payment Mode</label>
                                <select className="form-select" name="paymentMode" value={fee.paymentMode} onChange={handleChange}>
                                    <option>Cash</option>
                                    <option>UPI</option>
                                    <option>Card</option>
                                    <option>Net Banking</option>
                                </select>
                            </div>

                            <div className="col-md-6 mb-3">
                                <label className="form-label">Transaction ID</label>
                                <Input type="text" name="transactionId" value={fee.transactionId} onChange={handleChange} placeholder="Transaction ID" />
                            </div>

                            <div className="col-12 mb-3">
                                <label className="form-label">Remarks</label>
                                <textarea
                                    className="form-control"
                                    rows="4"
                                    name="remarks"
                                    value={fee.remarks}
                                    onChange={handleChange}
                                    placeholder="Enter Remarks"
                                ></textarea>
                            </div>

                        </div>

                        <div className="d-flex gap-2 mt-4">
                            <Button type="submit" text={isSaving ? "Saving..." : "Update Fee"} className="btn btn-success" disabled={isSaving} />
                            <Button type="button" text="Cancel" className="btn btn-secondary" onClick={() => navigate("/fees")} disabled={isSaving} />
                        </div>
                    </form>
                </div>
            </div>
        </AdminLayout>
    );
}

export default EditFee;
