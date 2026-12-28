import { useEffect, useRef, useState } from "react";
import apiRequest from "../../services/api";

function ProfilePhotoUpload({ fallbackUrl }) {
    const inputRef = useRef(null);
    const [photoUrl, setPhotoUrl] = useState(fallbackUrl || "");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        setPhotoUrl(fallbackUrl || "");
    }, [fallbackUrl]);

    useEffect(() => {
        let mounted = true;
        apiRequest("/storage/cloudinary/profile")
            .then(result => {
                if (mounted && result.secureUrl) setPhotoUrl(result.secureUrl);
            })
            .catch(requestError => {
                if (mounted && requestError.message !== "Cloudinary is not configured") {
                    setError(requestError.message || "Unable to load your profile photo.");
                }
            });
        return () => { mounted = false; };
    }, []);

    async function uploadPhoto(event) {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        setError("");
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
            setError("Choose a JPG, PNG, or WebP image.");
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            setError("Profile photos must be 5 MB or smaller.");
            return;
        }

        setBusy(true);
        try {
            const signature = await apiRequest("/storage/cloudinary/signature", "POST", {});
            const formData = new FormData();
            formData.append("api_key", signature.apiKey);
            formData.append("timestamp", String(signature.timestamp));
            formData.append("folder", signature.folder);
            formData.append("public_id", signature.publicId);
            formData.append("allowed_formats", signature.allowedFormats.join(","));
            formData.append("overwrite", "true");
            formData.append("signature", signature.signature);
            formData.append("file", file);

            const uploadResponse = await fetch(`https://api.cloudinary.com/v1_1/${signature.cloudName}/image/upload`, {
                method: "POST",
                body: formData
            });
            const uploaded = await uploadResponse.json();
            if (!uploadResponse.ok) throw new Error(uploaded.error?.message || "Cloudinary upload failed.");

            const registered = await apiRequest("/storage/cloudinary/asset", "POST", {
                publicId: uploaded.public_id,
                format: uploaded.format,
                version: uploaded.version,
                signature: uploaded.signature,
                secureUrl: uploaded.secure_url
            });
            setPhotoUrl(registered.secureUrl);
        } catch (uploadError) {
            setError(uploadError.message || "Unable to upload your profile photo.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="d-flex align-items-center gap-3">
            {photoUrl ? (
                <img
                    src={photoUrl}
                    alt="Profile"
                    className="rounded-circle border object-fit-cover"
                    width="64"
                    height="64"
                />
            ) : (
                <div className="rounded-circle bg-primary-subtle text-primary d-flex align-items-center justify-content-center" style={{ width: 64, height: 64 }}>
                    <i className="bi bi-person fs-3" aria-hidden="true" />
                </div>
            )}
            <div>
                <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="visually-hidden" onChange={uploadPhoto} />
                <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => inputRef.current?.click()} disabled={busy}>
                    {busy ? "Uploading…" : "Update photo"}
                </button>
                <div className="small text-muted mt-1">JPG, PNG, or WebP · up to 5 MB</div>
                {error && <div className="small text-danger mt-1" role="alert">{error}</div>}
            </div>
        </div>
    );
}

export default ProfilePhotoUpload;
