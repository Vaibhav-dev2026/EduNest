export function isCloudinaryProfileUrl(secureUrl, { cloudName, publicId, version, format }) {
    try {
        const url = new URL(String(secureUrl));
        const expectedPath = `/${cloudName}/image/upload/v${version}/${publicId}.${format}`;
        return url.origin === "https://res.cloudinary.com"
            && url.pathname === expectedPath
            && !url.search
            && !url.hash;
    } catch {
        return false;
    }
}
