export function formatDate(date) {

    const options = {

        day: "2-digit",

        month: "short",

        year: "numeric"

    };

    return new Date(date).toLocaleDateString(

        "en-IN",

        options

    );

}

export function generateId(prefix = "EDU") {

    return `${prefix}${Date.now()}`;

}

export function calculateDueFee(

    totalFee,

    paidFee

) {

    return Number(totalFee) - Number(paidFee);

}

export function capitalize(text) {

    if (!text) return "";

    return text.charAt(0).toUpperCase() +

        text.slice(1).toLowerCase();

}

export function formatCurrency(amount) {

    return new Intl.NumberFormat(

        "en-IN",

        {

            style: "currency",

            currency: "INR"

        }

    ).format(amount);

}

export function debounce(

    callback,

    delay = 500

) {

    let timer;

    return (...args) => {

        clearTimeout(timer);

        timer = setTimeout(() => {

            callback(...args);

        }, delay);

    };

}