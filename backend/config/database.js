import { MongoClient } from "mongodb";
import dotenv from "dotenv";
import { getTenantContext } from "./tenantContext.js";

dotenv.config();

const client = new MongoClient(process.env.MONGODB_URI);

let database;
let rawDatabase;

function addTenantFilter(filter) {
    const context = getTenantContext();
    if (!context?.tenantId) return filter || {};
    return { tenantId: context.tenantId, ...(filter || {}) };
}

function prepareTenantDocument(document) {
    const context = getTenantContext();
    if (!context?.tenantId) return document;
    return { tenantId: context.tenantId, ...(document || {}) };
}

function wrapCollection(collection) {
    return new Proxy(collection, {
        get(target, property, receiver) {
            const context = getTenantContext();
            if (!context?.tenantId) {
                return Reflect.get(target, property, receiver);
            }

            if (property === "find") {
                return (filter = {}, options) => target.find(addTenantFilter(filter), options);
            }
            if (property === "findOne") {
                return (filter = {}, options) => target.findOne(addTenantFilter(filter), options);
            }
            if (property === "countDocuments") {
                return (filter = {}, options) => target.countDocuments(addTenantFilter(filter), options);
            }
            if (property === "estimatedDocumentCount") {
                return options => target.estimatedDocumentCount(options);
            }
            if (property === "insertOne") {
                return (document, options) => target.insertOne(prepareTenantDocument(document), options);
            }
            if (property === "insertMany") {
                return (documents, options) => target.insertMany(
                    (documents || []).map(prepareTenantDocument),
                    options
                );
            }
            if (property === "updateOne") {
                return (filter, update, options) => target.updateOne(addTenantFilter(filter), update, options);
            }
            if (property === "updateMany") {
                return (filter, update, options) => target.updateMany(addTenantFilter(filter), update, options);
            }
            if (property === "replaceOne") {
                return (filter, replacement, options) => target.replaceOne(
                    addTenantFilter(filter),
                    prepareTenantDocument(replacement),
                    options
                );
            }
            if (property === "deleteOne") {
                return (filter, options) => target.deleteOne(addTenantFilter(filter), options);
            }
            if (property === "deleteMany") {
                return (filter, options) => target.deleteMany(addTenantFilter(filter), options);
            }
            if (property === "aggregate") {
                return (pipeline = [], options) => target.aggregate(
                    [{ $match: { tenantId: context.tenantId } }, ...pipeline],
                    options
                );
            }
            return Reflect.get(target, property, receiver);
        }
    });
}

const databaseProxy = {
    collection(name) {
        return wrapCollection(rawDatabase.collection(name));
    }
};

export async function connectDB() {
    try {
        await client.connect();

        rawDatabase = client.db(process.env.DB_NAME);
        database = databaseProxy;

        console.log("✅ MongoDB Connected Successfully");

        return database;
    } catch (error) {
        console.error("❌ MongoDB Connection Failed");
        console.error(error);
        process.exit(1);
    }
}

export function getDB() {
    return database;
}

export function getRawDB() {
    return rawDatabase;
}