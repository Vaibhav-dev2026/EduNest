export function formatDate(dateValue) {
    if (!dateValue || dateValue === "Not Available" || dateValue === "—") return "—";
    if (typeof dateValue === "string") {
        const trimmed = dateValue.trim();
        if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) return trimmed;
        if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
            const parts = trimmed.split("T")[0].split("-");
            if (parts.length === 3) {
                return `${parts[2]}/${parts[1]}/${parts[0]}`;
            }
        }
    }
    const d = new Date(dateValue);
    if (isNaN(d.getTime())) return String(dateValue || "—");
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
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