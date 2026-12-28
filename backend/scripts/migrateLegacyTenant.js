import dotenv from "dotenv";
import { MongoClient, ObjectId } from "mongodb";

dotenv.config({ path: new URL("../.env", import.meta.url) });

const apply = process.argv.includes("--apply");
const uri = process.env.MONGODB_URI;
const dbName = process.env.DB_NAME || "edunest";

if (!uri) {
    console.error("MONGODB_URI is required");
    process.exit(1);
}

const tenantCollections = [
    "users", "students", "teachers", "courses", "batches", "attendance",
    "fees", "materials", "studyMaterials", "notices", "notifications"
];

const client = new MongoClient(uri);

async function main() {
    await client.connect();
    const db = client.db(dbName);
    const now = new Date();
    let tenant = await db.collection("tenants").findOne({ slug: "legacy-edunest" });

    if (!tenant && apply) {
        const result = await db.collection("tenants").insertOne({
            name: "Legacy EduNest Institute",
            slug: "legacy-edunest",
            status: "active",
            isDefault: true,
            branding: { logoUrl: "", primaryColor: "#0d6efd", secondaryColor: "#6c757d" },
            contact: {},
            settings: {},
            subscription: { planCode: "legacy", status: "active" },
            createdAt: now,
            updatedAt: now
        });
        tenant = await db.collection("tenants").findOne({ _id: result.insertedId });
    }

    const tenantId = tenant?._id || new ObjectId();
    const report = {
        mode: apply ? "apply" : "dry-run",
        database: dbName,
        tenantId: String(tenantId),
        before: {},
        after: {},
        memberships: { wouldCreate: 0, existing: 0, skipped: 0 }
    };

    for (const name of tenantCollections) {
        const collection = db.collection(name);
        const beforeWithTenant = await collection.countDocuments({ tenantId: tenantId });
        const beforeMissingTenant = await collection.countDocuments({
            tenantId: { $exists: false }
        });
        report.before[name] = { withTenant: beforeWithTenant, missingTenant: beforeMissingTenant };

        if (apply && beforeMissingTenant > 0) {
            await collection.updateMany(
                { tenantId: { $exists: false } },
                { $set: { tenantId, migratedAt: now } }
            );
        }

        report.after[name] = apply
            ? await collection.countDocuments({ tenantId })
            : beforeWithTenant;
    }

    if (apply) {
        const users = await db.collection("users").find({}).toArray();
        for (const user of users) {
            const existing = await db.collection("memberships").findOne({
                tenantId,
                userId: user._id
            });
            if (existing) {
                report.memberships.existing++;
                continue;
            }
            const role = ["admin", "teacher", "student"].includes(String(user.role).toLowerCase())
                ? String(user.role).toLowerCase()
                : "student";
            await db.collection("memberships").insertOne({
                tenantId,
                userId: user._id,
                role,
                status: String(user.status).toLowerCase() === "active" ? "active" : "inactive",
                isPrimary: true,
                legacyMigrated: true,
                createdAt: now,
                updatedAt: now
            });
            report.memberships.wouldCreate++;
        }
    } else {
        const missingMemberships = await db.collection("users").countDocuments({
            _id: {
                $nin: await db.collection("memberships").distinct("userId", { tenantId: tenantId })
            }
        });
        report.memberships.wouldCreate = missingMemberships;
    }

    await db.collection("migrationReports").insertOne({
        migration: "legacyTenant",
        mode: report.mode,
        report,
        createdAt: now
    }).catch(() => {});

    console.log(JSON.stringify(report, null, 2));
}

main()
    .catch(error => {
        console.error(error.name + ": " + error.message);
        process.exitCode = 1;
    })
    .finally(() => client.close());
