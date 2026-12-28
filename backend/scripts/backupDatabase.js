import fs from "fs";
import path from "path";
import dotenv from "dotenv";
import mongodb from "mongodb";
import { EJSON } from "bson";

const { MongoClient } = mongodb;

dotenv.config();

const uri = process.env.MONGODB_URI;
const dbName = process.env.DB_NAME || "edunest";
const outputDir = process.argv[2];

if (!uri || !outputDir) {
    console.error("Usage: node scripts/backupDatabase.js <output-directory>");
    process.exit(1);
}

const client = new MongoClient(uri);

async function main() {
    await client.connect();
    const db = client.db(dbName);
    fs.mkdirSync(outputDir, { recursive: true });

    const collections = await db.listCollections({}, { nameOnly: true }).toArray();
    const manifest = {
        database: dbName,
        createdAt: new Date().toISOString(),
        collections: {}
    };

    for (const entry of collections) {
        const name = entry.name;
        const documents = await db.collection(name).find({}).toArray();
        fs.writeFileSync(
            path.join(outputDir, `${name}.json`),
            EJSON.stringify(documents, null, 2),
            "utf8"
        );
        manifest.collections[name] = documents.length;
    }

    fs.writeFileSync(
        path.join(outputDir, "manifest.json"),
        JSON.stringify(manifest, null, 2),
        "utf8"
    );
    console.log(JSON.stringify(manifest, null, 2));
}

main()
    .catch(error => {
        console.error(error.name + ": " + error.message);
        process.exitCode = 1;
    })
    .finally(() => client.close());
