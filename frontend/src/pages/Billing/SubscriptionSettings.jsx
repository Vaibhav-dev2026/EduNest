import { useEffect, useState } from "react";
import AdminLayout from "../../layouts/AdminLayout";
import PageHeader from "../../components/common/PageHeader";
import Loader from "../../components/common/Loader";
import apiRequest from "../../services/api";

function SubscriptionSettings() {
    const [plans, setPlans] = useState([]);
    const [entitlements, setEntitlements] = useState(null);
    const [loading, setLoading] = useState(true);
    const [startingPlan, setStartingPlan] = useState("");
    const [cancelling, setCancelling] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        async function loadBilling() {
            try {
                const [plansResponse, accessResponse] = await Promise.all([
                    apiRequest("/subscriptions/plans"),
                    apiRequest("/subscriptions/entitlements")
                ]);
                setPlans(Array.isArray(plansResponse.plans) ? plansResponse.plans : []);
                setEntitlements(accessResponse);
            } catch (requestError) {
                setError(requestError.message || "Unable to load subscription details.");
            } finally {
                setLoading(false);
            }
        }
        loadBilling();
    }, []);

    async function startSubscription(planCode) {
        setStartingPlan(planCode);
        setError("");
        try {
            const result = await apiRequest("/subscriptions/create", "POST", { planCode });
            if (!result.shortUrl) throw new Error("The billing provider did not return a checkout link.");
            window.location.assign(result.shortUrl);
        } catch (requestError) {
            setError(requestError.message || "Unable to start the subscription.");
            setStartingPlan("");
        }
    }

    async function cancelSubscription() {
        if (!window.confirm("Schedule cancellation at the end of the current billing cycle? Access remains available until then.")) return;
        setCancelling(true);
        setError("");
        try {
            const result = await apiRequest("/subscriptions/cancel", "POST", {});
            setEntitlements(current => ({
                ...current,
                subscription: {
                    ...current.subscription,
                    status: result.status,
                    cancelAtCycleEnd: true
                }
            }));
        } catch (requestError) {
            setError(requestError.message || "Unable to cancel the subscription.");
        } finally {
            setCancelling(false);
        }
    }

    const subscription = entitlements?.subscription;

    return (
        <AdminLayout>
            <PageHeader title="Subscription & Billing" subtitle="Manage your institute plan and access" />
            {loading && <Loader text="Loading plans..." />}
            {error && <div className="alert alert-danger mt-4" role="alert">{error}</div>}
            {!loading && (
                <>
                    {subscription && (
                        <section className="card border-0 shadow-sm mt-4" aria-label="Current subscription">
                            <div className="card-body d-flex flex-wrap justify-content-between align-items-center gap-3">
                                <div>
                                    <h2 className="h5 mb-1">Current plan: {subscription.planCode || "Trial"}</h2>
                                    <p className="text-muted mb-0">Status: {subscription.status || "trial"}</p>
                                </div>
                                <div className="d-flex flex-column align-items-start align-items-md-end gap-2">
                                    <span className={`badge ${entitlements.access === "enabled" ? "bg-success" : "bg-warning text-dark"}`}>
                                        {entitlements.access === "enabled" ? "Access enabled" : "Access restricted"}
                                    </span>
                                    {subscription.cancelAtCycleEnd ? (
                                        <span className="small text-warning-emphasis">Cancellation scheduled at cycle end</span>
                                    ) : subscription.providerSubscriptionId && !["cancelled", "expired"].includes(String(subscription.status).toLowerCase()) && (
                                        <button type="button" className="btn btn-sm btn-outline-danger" onClick={cancelSubscription} disabled={cancelling}>
                                            {cancelling ? "Scheduling cancellation…" : "Cancel at cycle end"}
                                        </button>
                                    )}
                                </div>
                            </div>
                        </section>
                    )}
                    <div className="row g-3 mt-2">
                        {plans.map(plan => (
                            <div className="col-12 col-md-6 col-xl-4" key={plan.code}>
                                <article className="card h-100 border-0 shadow-sm">
                                    <div className="card-body d-flex flex-column">
                                        <h2 className="h4">{plan.name}</h2>
                                        <p className="text-muted">{plan.description}</p>
                                        <p className="display-6 fw-semibold mb-3">
                                            {plan.currency || "INR"} {Number(plan.amount).toLocaleString()}
                                            <small className="fs-6 text-muted"> / {plan.interval || "billing cycle"}</small>
                                        </p>
                                        <ul className="list-unstyled mb-4">
                                            {(Array.isArray(plan.features) ? plan.features : []).map((feature, index) => (
                                                <li className="mb-2" key={`${plan.code}-feature-${index}`}>
                                                    <i className="bi bi-check2 text-success me-2" aria-hidden="true" />
                                                    {feature}
                                                </li>
                                            ))}
                                            {plan.entitlements && Object.entries(plan.entitlements).map(([name, value]) => (
                                                <li className="mb-2 text-muted" key={`${plan.code}-${name}`}>
                                                    {name.replace(/[A-Z]/g, letter => ` ${letter.toLowerCase()}`)}: {String(value)}
                                                </li>
                                            ))}
                                        </ul>
                                        <button
                                            type="button"
                                            className="btn btn-primary mt-auto"
                                            disabled={Boolean(startingPlan)}
                                            onClick={() => startSubscription(plan.code)}
                                        >
                                            {startingPlan === plan.code ? "Connecting to billing…" : "Choose plan"}
                                        </button>
                                    </div>
                                </article>
                            </div>
                        ))}
                        {plans.length === 0 && !error && (
                            <div className="col-12"><div className="alert alert-info">No subscription plans are available yet.</div></div>
                        )}
                    </div>
                    <p className="small text-muted mt-4">
                        Checkout and recurring billing are provided by Razorpay. Your plan access updates after the provider confirms payment.
                    </p>
                </>
            )}
        </AdminLayout>
    );
}

export default SubscriptionSettings;
