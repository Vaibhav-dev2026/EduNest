# EduNest

EduNest is a multi-tenant education SaaS application built with React, a native Node.js HTTP server, Bootstrap, and MongoDB.

## Features

- Admin, teacher, and student workspaces
- Tenant and institute onboarding
- Platform and institute role separation
- Tenant-scoped data access
- Secure password hashing and OTP flows
- Brevo outbox integration readiness
- Razorpay fee payment verification and webhook handling
- SaaS subscription entitlement APIs
- LiveKit classroom token integration
- Cloudinary signed upload support
- Tenant-aware FAQ assistant
- Timetable, assignments, assessments, results, admissions, and progress APIs

## Local setup

Backend:

```powershell
cd backend
Copy-Item .env.example .env
npm install
npm start
```

Frontend:

```powershell
cd frontend
Copy-Item .env.example .env
npm install
npm start
```

## Documentation

See [architecture](docs/ARCHITECTURE.md), [multi-tenancy](docs/MULTI_TENANCY.md), [deployment](docs/DEPLOYMENT.md), [testing](docs/TESTING.md), and [migration plan](docs/MIGRATION_PLAN.md).
