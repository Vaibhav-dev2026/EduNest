# API Documentation

Protected endpoints require `Authorization: Bearer <token>`. Multi-tenant requests use `X-Tenant-ID` or the token membership context.

Main endpoint groups include `/login`, `/signup`, `/institutes/register`, `/tenant`, `/platform/tenants`, core academic CRUD, `/notifications`, Razorpay fee and webhook endpoints, `/subscriptions/*`, `/livekit/token`, `/storage/cloudinary/signature`, `/ai/chat`, and `/learning/:resource`.
