import React, { useEffect, useState } from "react";
import StudentLayout from "../../layouts/StudentLayout";
import PageHeader from "../../components/common/PageHeader";
import Table from "../../components/common/Table";
import Loader from "../../components/common/Loader";
import EmptyState from "../../components/common/EmptyState";
import { getCurrentUser } from "../../services/authService";
import { getFees } from "../../services/feeService";
import apiRequest from "../../services/api";

function loadRazorpayCheckout() {
    if (window.Razorpay) return Promise.resolve(true);
    return new Promise(resolve => {
        const existing = document.getElementById("razorpay-checkout");
        if (existing) {
            existing.addEventListener("load", () => resolve(true), { once: true });
            existing.addEventListener("error", () => resolve(false), { once: true });
            return;
        }
        const script = document.createElement("script");
        script.id = "razorpay-checkout";
        script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.onload = () => resolve(true);
        script.onerror = () => resolve(false);
        document.body.appendChild(script);
    });
}

function MyFees() {
    const user = getCurrentUser() || {};
    const fullName = `${user.firstName || ""} ${user.lastName || ""}`.trim();

    const [fees, setFees] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [paymentMessage, setPaymentMessage] = useState("");
    const [payingFeeId, setPayingFeeId] = useState(null);
    const [paymentAmounts, setPaymentAmounts] = useState({});

    useEffect(() => {
        loadFees();
    }, []);

    async function loadFees() {
        try {
            setLoading(true);
            const data = await getFees();
            const myFees = data.filter(record => {
                // Match by referenceId (studentId) OR full name from enriched studentName field
                const byId = record.studentId === user.referenceId;
                const byName = record.studentName && record.studentName.toLowerCase() === fullName.toLowerCase();
                const byStudent = record.student && record.student.toLowerCase() === fullName.toLowerCase();
                return byId || byName || byStudent;
            });
            setFees(myFees);
        } catch (err) {
            setError("Failed to load fee data.");
        } finally {
            setLoading(false);
        }
    }

    async function payFee(fee) {
        setError(null);
        setPaymentMessage("");
        setPayingFeeId(String(fee._id));
        try {
            const loaded = await loadRazorpayCheckout();
            if (!loaded || !window.Razorpay) throw new Error("Razorpay Checkout could not be loaded.");
            const order = await apiRequest("/payments/fees/order", "POST", {
                feeId: fee._id,
                amount: paymentAmounts[fee._id] || Number(fee.dueFee || 0)
            });
            let verificationStarted = false;
            const checkout = new window.Razorpay({
                key: order.keyId,
                amount: order.amount,
                currency: order.currency,
                order_id: order.orderId,
                name: "EduNest",
                description: `Fee payment - ${fee.course || "Institute fee"}`,
                handler: async paymentResponse => {
                    verificationStarted = true;
                    try {
                        await apiRequest("/payments/fees/verify", "POST", paymentResponse);
                        setPaymentMessage("Payment verified by the server. Your fee balance is being refreshed.");
                        await loadFees();
                    } catch (verificationError) {
                        setError(verificationError.message || "Payment verification failed. Contact your institute.");
                    } finally {
                        setPayingFeeId(null);
                    }
                },
                modal: {
                    ondismiss: async () => {
                        if (!verificationStarted) {
                            try {
                                await apiRequest("/payments/fees/cancel", "POST", { orderId: order.orderId });
                            } catch (cancelError) {
                                console.warn("Could not release dismissed checkout:", cancelError.message);
                            }
                        }
                        setPayingFeeId(null);
                    }
                },
                theme: { color: "#0d6efd" }
            });
            checkout.on("payment.failed", () => {
                setError("Payment was not completed. Your fee balance has not been changed.");
                apiRequest("/payments/fees/cancel", "POST", { orderId: order.orderId })
                    .catch(cancelError => console.warn("Could not release failed checkout:", cancelError.message));
                setPayingFeeId(null);
            });
            checkout.open();
        } catch (paymentError) {
            setError(paymentError.message || "Unable to start the payment.");
            setPayingFeeId(null);
        }
    }

    return (
        <StudentLayout>
            <PageHeader title="My Fees" subtitle="View your fee payment history" />
            
            {loading && <Loader text="Loading fees..." />}
            {error && <div className="alert alert-danger mt-4">{error}</div>}
            {paymentMessage && <div className="alert alert-success mt-4">{paymentMessage}</div>}
            
            {!loading && !error && (
                <div className="card shadow-sm border-0 mt-4">
                    <div className="card-body p-4">
                        {fees.length === 0 ? (
                            <EmptyState title="No Fee Records" icon="bi-cash-stack" />
                        ) : (
                            <Table>
                                <thead>
                                    <tr>
                                        <th>Receipt No</th>
                                        <th>Course</th>
                                        <th>Total Fee</th>
                                        <th>Paid Fee</th>
                                        <th>Due Fee</th>
                                        <th>Payment Date</th>
                                        <th>Status</th>
                                        <th>Online payment</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {fees.map((fee, idx) => (
                                        <tr key={fee._id || idx}>
                                            <td>{fee.receiptNo || "—"}</td>
                                            <td>{fee.course || "—"}</td>
                                            <td>₹{fee.totalFee || 0}</td>
                                            <td>₹{fee.paidFee || 0}</td>
                                            <td>₹{fee.dueFee || 0}</td>
                                            <td>{fee.paymentDateFormatted || fee.paymentDate || "—"}</td>
                                            <td>
                                                <span className={`badge ${Number(fee.dueFee) <= 0 ? 'bg-success' : 'bg-warning'}`}>
                                                    {Number(fee.dueFee) <= 0 ? 'Paid' : 'Pending'}
                                                </span>
                                            </td>
                                            <td>
                                                {Number(fee.dueFee) > 0 && (
                                                    <div className="d-flex gap-2">
                                                        <input
                                                            aria-label={`Amount to pay for ${fee.course || "fee"}`}
                                                            className="form-control form-control-sm"
                                                            type="number"
                                                            min="0.01"
                                                            max={Number(fee.dueFee)}
                                                            step="0.01"
                                                            value={paymentAmounts[fee._id] ?? fee.dueFee}
                                                            onChange={event => setPaymentAmounts(previous => ({
                                                                ...previous,
                                                                [fee._id]: event.target.value
                                                            }))}
                                                            disabled={Boolean(payingFeeId)}
                                                        />
                                                        <button
                                                            type="button"
                                                            className="btn btn-sm btn-primary text-nowrap"
                                                            onClick={() => payFee(fee)}
                                                            disabled={Boolean(payingFeeId)}
                                                        >
                                                            {payingFeeId === String(fee._id) ? "Opening..." : "Pay"}
                                                        </button>
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </Table>
                        )}
                    </div>
                </div>
            )}
        </StudentLayout>
    );
}

export default MyFees;
