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
    return { ...(filter || {}), tenantId: context.tenantId };
}

function prepareTenantDocument(document) {
    const context = getTenantContext();
    if (!context?.tenantId) return document;
    return { ...(document || {}), tenantId: context.tenantId };
}

function protectUpdate(update) {
    if (Array.isArray(update)) {
        throw new Error("Update pipelines are not supported for tenant-scoped writes");
    }
    const safeUpdate = { ...(update || {}) };
    for (const [operator, value] of Object.entries(safeUpdate)) {
        if (operator.startsWith("$") && value && typeof value === "object") {
            const safeValue = { ...value };
            for (const [field, newField] of Object.entries(safeValue)) {
                if (field === "tenantId" || field.startsWith("tenantId.")
                    || (operator === "$rename" && (
                        newField === "tenantId" || String(newField).startsWith("tenantId.")
                    ))) {
                    delete safeValue[field];
                }
            }
            safeUpdate[operator] = safeValue;
        }
    }
    if (!Object.keys(safeUpdate).some(key => key.startsWith("$"))) {
        delete safeUpdate.tenantId;
        return { ...safeUpdate, tenantId: getTenantContext().tenantId };
    }
    return safeUpdate;
}

export function wrapCollection(collection) {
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
                return options => target.countDocuments({ tenantId: context.tenantId }, options);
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
                return (filter, update, options) => target.updateOne(
                    addTenantFilter(filter),
                    protectUpdate(update),
                    options
                );
            }
            if (property === "updateMany") {
                return (filter, update, options) => target.updateMany(
                    addTenantFilter(filter),
                    protectUpdate(update),
                    options
                );
            }
            if (property === "replaceOne") {
                return (filter, replacement, options) => target.replaceOne(
                    addTenantFilter(filter),
                    prepareTenantDocument(replacement),
                    options
                );
            }
            if (property === "findOneAndUpdate") {
                return (filter, update, options) => target.findOneAndUpdate(
                    addTenantFilter(filter),
                    protectUpdate(update),
                    options
                );
            }
            if (property === "findOneAndReplace") {
                return (filter, replacement, options) => target.findOneAndReplace(
                    addTenantFilter(filter),
                    prepareTenantDocument(replacement),
                    options
                );
            }
            if (property === "findOneAndDelete") {
                return (filter, options) => target.findOneAndDelete(addTenantFilter(filter), options);
            }
            if (property === "distinct") {
                return (field, filter = {}, options) => target.distinct(field, addTenantFilter(filter), options);
            }
            if (property === "bulkWrite") {
                return (operations, options) => target.bulkWrite(
                    (operations || []).map(operation => {
                        if (operation.insertOne) {
                            return { insertOne: { ...operation.insertOne, document: prepareTenantDocument(operation.insertOne.document) } };
                        }
                        if (operation.updateOne) {
                            return { updateOne: { ...operation.updateOne, filter: addTenantFilter(operation.updateOne.filter), update: protectUpdate(operation.updateOne.update) } };
                        }
                        if (operation.updateMany) {
                            return { updateMany: { ...operation.updateMany, filter: addTenantFilter(operation.updateMany.filter), update: protectUpdate(operation.updateMany.update) } };
                        }
                        if (operation.replaceOne) {
                            return { replaceOne: { ...operation.replaceOne, filter: addTenantFilter(operation.replaceOne.filter), replacement: prepareTenantDocument(operation.replaceOne.replacement) } };
                        }
                        if (operation.deleteOne) {
                            return { deleteOne: { ...operation.deleteOne, filter: addTenantFilter(operation.deleteOne.filter) } };
                        }
                        if (operation.deleteMany) {
                            return { deleteMany: { ...operation.deleteMany, filter: addTenantFilter(operation.deleteMany.filter) } };
                        }
                        throw new Error("Unsupported tenant-scoped bulkWrite operation");
                    }),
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