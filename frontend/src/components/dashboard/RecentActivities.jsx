import { formatDate } from "../../utils/helpers";

function parseTimestamp(val) {
    if (!val) return 0;
    if (typeof val === "number") return val;
    const str = String(val).trim();
    if (!str || str === "Not Available" || str === "—") return 0;

    if (/^\d{2}\/\d{2}\/\d{4}$/.test(str)) {
        const [dd, mm, yyyy] = str.split("/").map(Number);
        const ts = new Date(yyyy, mm - 1, dd).getTime();
        return isNaN(ts) ? 0 : ts;
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
        const [yyyy, mm, dd] = str.split("-").map(Number);
        const ts = new Date(yyyy, mm - 1, dd).getTime();
        return isNaN(ts) ? 0 : ts;
    }

    const ts = new Date(str).getTime();
    return isNaN(ts) ? 0 : ts;
}

function getItemTimestamp(item, fallbackFields = [], preferUpdated = false) {
    if (!item) return 0;

    const createdTs = parseTimestamp(item.createdAt);
    const updatedTs = parseTimestamp(item.updatedAt);

    if (preferUpdated && (updatedTs > 0 || createdTs > 0)) {
        return Math.max(createdTs, updatedTs);
    }
    if (createdTs > 0) return createdTs;

    for (const field of fallbackFields) {
        const ts = parseTimestamp(item[field]);
        if (ts > 0) return ts;
    }

    if (updatedTs > 0) return updatedTs;

    if (item._id && typeof item._id === "string" && /^[0-9a-fA-F]{24}$/.test(item._id)) {
        const oidTs = parseInt(item._id.substring(0, 8), 16) * 1000;
        if (!isNaN(oidTs) && oidTs > 0) return oidTs;
    }

    return 0;
}

function RecentActivities({
    students = [],
    fees = [],
    attendance = [],
    materials = [],
    notices = []
}) {
    // Quick lookup map for resolving student names if missing on fee/attendance records
    const studentNameById = new Map();
    (students || []).forEach(s => {
        const full = `${s.firstName || ""} ${s.lastName || ""}`.trim();
        if (full) {
            if (s.studentId) studentNameById.set(String(s.studentId).toLowerCase(), full);
            if (s._id) studentNameById.set(String(s._id).toLowerCase(), full);
        }
    });

    const rawActivities = [];

    // Recent Students
    (students || [])
        .map(s => ({ item: s, ts: getItemTimestamp(s, ["joiningDate"]) }))
        .sort((a, b) => b.ts - a.ts)
        .slice(0, 5)
        .forEach(({ item: s, ts }) => {
            const name = `${s.firstName || ""} ${s.lastName || ""}`.trim() || "Student";
            const course = s.courseName || s.course || "Course";
            rawActivities.push({
                id: `stu-${s._id || s.studentId || name}`,
                title: `Student ${name} enrolled in ${course}`,
                time: s.joiningDateFormatted || formatDate(s.joiningDate || s.createdAt),
                icon: "bi-person-plus-fill",
                color: "text-primary bg-primary-subtle",
                ts
            });
        });

    // Recent Fees (preferUpdated = true so both new payments and accepted/updated payments surface immediately)
    (fees || [])
        .map(f => ({ item: f, ts: getItemTimestamp(f, ["paymentDate"], true) }))
        .sort((a, b) => b.ts - a.ts)
        .slice(0, 5)
        .forEach(({ item: f, ts }) => {
            let studentName = (f.studentName || f.student || "").trim();
            if ((!studentName || studentName === "Not Available") && f.studentId) {
                studentName = studentNameById.get(String(f.studentId).toLowerCase()) || "Student";
            }
            if (!studentName || studentName === "Not Available") studentName = "Student";

            const paid = Number(f.paidFee ?? f.paidAmount ?? f.amount ?? 0) || 0;
            const total = Number(f.totalFee ?? f.totalFees ?? f.total ?? 0) || 0;
            const mode = f.paymentMode && f.paymentMode !== "Not Available" ? ` via ${f.paymentMode}` : "";
            const status = f.status || (paid >= total && total > 0 ? "Paid" : paid > 0 ? "Partial" : "Pending");

            const title = paid > 0
                ? `Fee accepted from ${studentName} (₹${paid.toLocaleString("en-IN")}${mode} • ${status})`
                : `Fee record added for ${studentName} (₹${total.toLocaleString("en-IN")} • ${status})`;

            rawActivities.push({
                id: `fee-${f._id || f.feeId || ts}`,
                title,
                time: f.paymentDateFormatted || formatDate(f.paymentDate || f.createdAt),
                icon: "bi-cash-coin",
                color: "text-success bg-success-subtle",
                ts
            });
        });

    // Recent Attendance
    (attendance || [])
        .map(a => ({ item: a, ts: getItemTimestamp(a, ["attendanceDate", "date"]) }))
        .sort((a, b) => b.ts - a.ts)
        .slice(0, 5)
        .forEach(({ item: a, ts }) => {
            const studentOrBatch = a.studentName || a.batch || a.student || "Class";
            rawActivities.push({
                id: `att-${a._id || ts}`,
                title: `Attendance marked for ${studentOrBatch} (${a.status})`,
                time: a.attendanceDateFormatted || formatDate(a.attendanceDate || a.date),
                icon: "bi-calendar2-check-fill",
                color: "text-info bg-info-subtle",
                ts
            });
        });

    // Recent Study Materials
    (materials || [])
        .map(m => ({ item: m, ts: getItemTimestamp(m, ["uploadDate", "date"]) }))
        .sort((a, b) => b.ts - a.ts)
        .slice(0, 5)
        .forEach(({ item: m, ts }) => {
            rawActivities.push({
                id: `mat-${m._id || m.materialId || ts}`,
                title: `Study material uploaded: ${m.title}`,
                time: m.uploadDateFormatted || formatDate(m.uploadDate || m.createdAt),
                icon: "bi-file-earmark-pdf-fill",
                color: "text-danger bg-danger-subtle",
                ts
            });
        });

    // Recent Notices
    (notices || [])
        .map(n => ({ item: n, ts: getItemTimestamp(n, ["date", "publishDate"]) }))
        .sort((a, b) => b.ts - a.ts)
        .slice(0, 5)
        .forEach(({ item: n, ts }) => {
            rawActivities.push({
                id: `not-${n._id || n.noticeId || ts}`,
                title: `Notice posted: ${n.title}`,
                time: n.dateFormatted || formatDate(n.date || n.createdAt),
                icon: "bi-megaphone-fill",
                color: "text-warning bg-warning-subtle",
                ts
            });
        });

    const activities = rawActivities
        .sort((a, b) => b.ts - a.ts)
        .slice(0, 6);

    return (
        <div className="card h-100 shadow-sm border-0">
            <div className="card-header bg-white border-bottom border-secondary border-opacity-10 py-3">
                <div className="d-flex align-items-center justify-content-between">
                    <h6 className="fw-bold text-dark mb-0">
                        <i className="bi bi-clock-history text-primary me-2"></i>
                        Recent Institute Activity
                    </h6>
                    <span className="badge bg-light text-secondary">Realtime</span>
                </div>
            </div>

            <div className="card-body p-0">
                {activities.length === 0 ? (
                    <div className="text-center text-muted py-4">No recent activity recorded</div>
                ) : (
                    <ul className="list-group list-group-flush">
                        {activities.map((act, index) => (
                            <li className="list-group-item px-4 py-3 border-bottom border-light" key={act.id || index}>
                                <div className="d-flex align-items-center gap-3">
                                    <div className={`rounded-circle p-2 d-flex align-items-center justify-content-center ${act.color}`} style={{ width: "36px", height: "36px", flexShrink: 0 }}>
                                        <i className={`bi ${act.icon} fs-6`}></i>
                                    </div>
                                    <div className="flex-grow-1 overflow-hidden">
                                        <p className="mb-0 small fw-semibold text-dark text-truncate" title={act.title}>
                                            {act.title}
                                        </p>
                                        <span className="text-muted text-xs" style={{ fontSize: "0.75rem" }}>
                                            {act.time}
                                        </span>
                                    </div>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    );
}

export default RecentActivities;
