# Multi-Tenancy

EduNest uses shared MongoDB collections with tenant-scoped application isolation.

- `tenants` stores institutes and branding.
- `memberships` links users to institutes and roles.
- Tenant-owned records contain `tenantId`.
- API context comes from authentication and verified membership.
- Request `tenantId` values are never trusted for authorization.
- `X-Tenant-ID` can select an enrolled tenant.
- Platform Super Admin is separate from Institute Owner/Admin.
