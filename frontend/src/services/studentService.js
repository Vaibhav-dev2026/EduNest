import apiRequest from "./api";

export async function getStudents() {

    return await apiRequest("/students");

}

export async function getStudentById(id) {

    return await apiRequest(`/students/${id}`);

}

export async function addStudent(studentData) {

    return await apiRequest(

        "/students",

        "POST",

        studentData

    );

}

export async function updateStudent(id, studentData) {

    return await apiRequest(

        `/students/${id}`,

        "PUT",

        studentData

    );

}

export async function deleteStudent(id) {

    return await apiRequest(

        `/students/${id}`,

        "DELETE"

    );

}