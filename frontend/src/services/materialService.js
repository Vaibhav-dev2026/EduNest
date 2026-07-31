import apiRequest from "./api";

export async function getMaterials() {
    return await apiRequest("/materials");
}

export async function getMaterialById(id) {
    return await apiRequest(`/materials/${id}`);
}

export async function addMaterial(data) {
    return await apiRequest("/materials", "POST", data);
}

export async function deleteMaterial(id) {
    return await apiRequest(`/materials/${id}`, "DELETE");
}
