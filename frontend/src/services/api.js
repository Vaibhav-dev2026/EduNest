const BASE_URL = "http://localhost:5000";

const DEFAULT_HEADERS = {

    "Content-Type": "application/json"

};

async function apiRequest(

    endpoint,

    method = "GET",

    body = null

) {

    const options = {

        method,

        headers: DEFAULT_HEADERS

    };

    if (body) {

        options.body = JSON.stringify(body);

    }

    try {

        const response = await fetch(

            `${BASE_URL}${endpoint}`,

            options

        );

        const data = await response.json();

        if (!response.ok) {

            throw new Error(

                data.message ||

                "Something went wrong."

            );

        }

        return data;

    }

    catch (error) {

        console.error(

            "API Error :",

            error.message

        );

        throw error;

    }

}

export default apiRequest;