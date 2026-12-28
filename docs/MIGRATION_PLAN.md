# Migration Plan

Create a verified backup, run `npm run migrate:tenant:dry-run`, compare collection counts, and review account and relationship reports before applying.

Apply with `npm run migrate:tenant`.

The migration is idempotent and only adds `tenantId` and memberships. Production migration remains pending until backup and staging verification pass.
