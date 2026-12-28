import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";

function InstituteRegistration() {
    const navigate = useNavigate();
    const [form, setForm] = useState({
        name: "",
        slug: "",
        fullName: "",
        email: "",
        phone: "",
        password: ""
    });
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    function updateField(event) {
        const { name, value } = event.target;
        setForm(current => ({ ...current, [name]: value }));
    }

    async function submit(event) {
        event.preventDefault();
        setError("");
        setSuccess("");
        try {
            const apiUrl = process.env.REACT_APP_API_URL || "http://localhost:5000";
            const response = await fetch(`${apiUrl}/institutes/register`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(form)
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Registration failed");
            setSuccess(data.message);
            setTimeout(() => navigate("/login"), 1800);
        } catch (requestError) {
            setError(requestError.message);
        }
    }

    return (
        <div className="container py-5" style={{ maxWidth: "620px" }}>
            <div className="card shadow-sm">
                <div className="card-body p-4">
                    <h2 className="h4 mb-3">Register Your Institute</h2>
                    {error && <div className="alert alert-danger">{error}</div>}
                    {success && <div className="alert alert-success">{success}</div>}
                    <form onSubmit={submit}>
                        <div className="mb-3">
                            <label className="form-label" htmlFor="institute-name">Institute name</label>
                            <input id="institute-name" className="form-control" name="name" value={form.name} onChange={updateField} required />
                        </div>
                        <div className="mb-3">
                            <label className="form-label" htmlFor="workspace-slug">Workspace slug</label>
                            <input id="workspace-slug" className="form-control" name="slug" value={form.slug} onChange={updateField} required />
                        </div>
                        <div className="mb-3">
                            <label className="form-label" htmlFor="owner-name">Owner full name</label>
                            <input id="owner-name" className="form-control" name="fullName" value={form.fullName} onChange={updateField} required />
                        </div>
                        <div className="mb-3">
                            <label className="form-label" htmlFor="owner-email">Email</label>
                            <input id="owner-email" className="form-control" type="email" name="email" value={form.email} onChange={updateField} required />
                        </div>
                        <div className="mb-3">
                            <label className="form-label" htmlFor="owner-phone">Phone</label>
                            <input id="owner-phone" className="form-control" name="phone" value={form.phone} onChange={updateField} />
                        </div>
                        <div className="mb-3">
                            <label className="form-label" htmlFor="owner-password">Password</label>
                            <input id="owner-password" className="form-control" type="password" name="password" value={form.password} onChange={updateField} minLength="8" required />
                        </div>
                        <button className="btn btn-primary w-100" type="submit">Register Institute</button>
                    </form>
                    <div className="text-center mt-3">
                        <Link to="/login">Back to login</Link>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default InstituteRegistration;
