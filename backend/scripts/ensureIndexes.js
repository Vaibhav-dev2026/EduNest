import dotenv from "dotenv";
import mongodb from "mongodb";

dotenv.config();

const { MongoClient } = mongodb;
const uri = process.env.MONGODB_URI;
const dbName = process.env.DB_NAME || "edunest";

if (!uri) {
    console.error("MONGODB_URI is required");
    process.exit(1);
}

const indexDefinitions = {
    users: [{ key: { tenantId: 1, email: 1 } }],
    memberships: [
        { key: { tenantId: 1, userId: 1 }, options: { unique: true } },
        { key: { tenantId: 1, role: 1, status: 1 } }
    ],
    students: [
        { key: { tenantId: 1, studentId: 1 }, options: { unique: true, sparse: true } },
        { key: { tenantId: 1, batchId: 1 } }
    ],
    teachers: [
        { key: { tenantId: 1, teacherId: 1 }, options: { unique: true, sparse: true } }
    ],
    courses: [{ key: { tenantId: 1, courseId: 1 }, options: { unique: true, sparse: true } }],
    batches: [{ key: { tenantId: 1, batchId: 1 }, options: { unique: true, sparse: true } }],
    attendance: [
        { key: { tenantId: 1, studentId: 1, attendanceDate: 1 } },
        { key: { tenantId: 1, batchId: 1, attendanceDate: -1 } }
    ],
    fees: [
        { key: { tenantId: 1, studentId: 1 } },
        { key: { tenantId: 1, feeId: 1 }, options: { unique: true, sparse: true } }
    ],
    materials: [{ key: { tenantId: 1, courseId: 1 } }, { key: { tenantId: 1, batchId: 1 } }],
    notices: [{ key: { tenantId: 1, noticeDate: -1 } }],
    notifications: [{ key: { tenantId: 1, recipientId: 1, createdAt: -1 } }],
    paymentAttempts: [{ key: { tenantId: 1, providerOrderId: 1 }, options: { unique: true, sparse: true } }],
    feePaymentLocks: [{ key: { tenantId: 1, feeId: 1 }, options: { unique: true } }],
    webhookDeliveries: [{ key: { provider: 1, eventId: 1 }, options: { unique: true } }],
    emailOutbox: [{ key: { status: 1, nextAttemptAt: 1 } }, { key: { eventKey: 1 }, options: { unique: true, sparse: true } }],
    emailVerifications: [{ key: { userId: 1 }, options: { unique: true } }],
    passwordResets: [{ key: { userId: 1 }, options: { unique: true } }],
    classSchedules: [{ key: { tenantId: 1, startAt: 1 } }],
    liveSessions: [{ key: { tenantId: 1, status: 1, startAt: -1 } }],
    subscriptions: [
        { key: { tenantId: 1, status: 1 } },
        { key: { providerSubscriptionId: 1 }, options: { unique: true, sparse: true } }
    ],
    mediaAssets: [{ key: { tenantId: 1, ownerUserId: 1, purpose: 1 }, options: { unique: true } }],
    refunds: [{ key: { providerRefundId: 1 }, options: { unique: true, sparse: true } }],
    supportKnowledgeBase: [{ key: { tenantId: 1, roles: 1 } }],
    assignments: [{ key: { tenantId: 1, dueAt: 1 } }],
    results: [{ key: { tenantId: 1, studentId: 1 } }],
    admissions: [{ key: { tenantId: 1, status: 1, createdAt: -1 } }]
};

const client = new MongoClient(uri);

async function main() {
    await client.connect();
    const db = client.db(dbName);
    const report = [];
    for (const [name, definitions] of Object.entries(indexDefinitions)) {
        for (const definition of definitions) {
            await db.collection(name).createIndex(definition.key, definition.options || {});
            report.push({ collection: name, key: definition.key });
        }
    }
    console.log(JSON.stringify({ database: dbName, indexesEnsured: report.length }, null, 2));
}

main()
    .catch(error => {
        console.error(error.name + ": " + error.message);
        process.exitCode = 1;
    })
    .finally(() => client.close());
