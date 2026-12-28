export function isPaymentAttemptOwner(attempt, user) {
    if (attempt.userId) {
        return String(attempt.userId) === String(user._id);
    }

    if (user.referenceId && attempt.studentId
        && String(attempt.studentId) === String(user.referenceId)) {
        return true;
    }

    return Boolean(user.email && attempt.studentEmail
        && String(attempt.studentEmail).toLowerCase() === String(user.email).toLowerCase());
}
