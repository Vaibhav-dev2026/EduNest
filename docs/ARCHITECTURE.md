# EduNest Architecture

EduNest is a modular monolith preserving the native Node.js HTTP server and React frontend. MongoDB uses shared collections with tenant identifiers.

Core domains include authentication, memberships, tenants, subscriptions, academic records, attendance, fees, payments, materials, notices, notifications, live classes, storage, AI support, learning modules, and audit logs.

Every tenant-owned operation is established from a verified membership or the legacy/default tenant migration. The database proxy injects `tenantId` into tenant-scoped reads and writes. Platform-admin operations use the raw database.
