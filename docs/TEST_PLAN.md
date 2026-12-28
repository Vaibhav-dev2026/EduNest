# EduNest Complete Test Plan

## Test environments

1. Unit tests: no database changes.
2. Integration tests: isolated local test database with generated, disposable fixtures. Never point tests at production.
3. Manual acceptance: staging tenant accounts only.
4. Lighthouse: production-like frontend build and separately the deployed staging URL.

## Automated suite

### Pull request gate

- Backend JavaScript syntax check.
- `npm test` unit tests.
- MongoDB test-database integration tests (tenant isolation, membership roles, migration dry-run).
- Frontend production build.
- React Testing Library route and registration tests.
- API contract tests for unauthenticated, invalid input, authorized, and forbidden paths.
- Secret scan and `git diff --check`.

### Nightly or pre-release

- End-to-end login and institute onboarding.
- CRUD regression for students, teachers, courses, batches, attendance, fees, materials, notices.
- Tenant A/B boundary tests for list, get-by-id, create, update and delete.
- Password migration, OTP limits/expiry, email outbox retry.
- Razorpay test-mode order/signature/webhook deduplication.
- LiveKit token role permissions and session membership.
- Cloudinary signature and private file authorization.
- AI knowledge-base filtering by tenant and role.
- Subscription lifecycle and server-side entitlements.
- Cross-tab/reconnect notification checks.
- Mobile/tablet/desktop Playwright runs.

## Manual acceptance checklist

- Verify institute owner registration, verification, workspace branding and tenant switching.
- Verify separate platform and institute administration roles.
- Verify each existing CRUD workflow and role-specific navigation.
- Verify fee balances, partial payment, failure, cancellation, receipt and refund.
- Verify email sender/domain and real delivery only with approved test addresses.
- Join a scheduled classroom as an authorized teacher and student; try an unrelated tenant account.
- Upload profile, logo and private document; verify unauthorized download is denied.
- Ask help assistant both verified and unsupported questions; attempt cross-tenant information requests.
- Verify notification delivery/read status across separate browsers and reconnect.
- Check keyboard navigation, labels, contrast, responsive layout and empty/error/loading states.

## Lighthouse

Run Lighthouse against the optimized frontend build served locally and the staging URL.

Record Performance, Accessibility, Best Practices and SEO scores, Largest Contentful Paint, Cumulative Layout Shift, Total Blocking Time, first meaningful image/font loading, console errors and failed network requests.

Target initial release scores: Performance >= 80, Accessibility >= 90, Best Practices >= 90, SEO >= 90. Treat local results as diagnostics; only staging/production-like metrics are release evidence.

## Release evidence

Attach test results, migration count comparisons, backup verification, integration credential readiness, Lighthouse output, unresolved issue list, and commit/remote SHA to every release report.

## Current local verification

Completed against the current local checkout:

- Backend unit tests: 19 passed, including tenant isolation, learning-resource access, entitlement limits, socket room scoping, institute-owner route permissions, provider-unavailable responses, payment-attempt ownership, and legacy password migration checks.
- Backend syntax checks: passed for the changed controller, routes, auth, and server modules.
- Local API smoke tests: 14/14 passed, including authenticated classroom listing, subscription entitlements, profile media lookup, tenant selection/denial, and student self-scoping for student and fee lists. These use the configured local MongoDB and do not establish production behavior.
- Frontend production build: passed with existing ESLint warnings.
- Backend production dependency audit: 0 vulnerabilities after updating the MongoDB driver to the patched 7.x release.
- Frontend dependency audit: safe fixes reduced the report from 58 to 41 findings, including one critical transitive finding in the legacy Create React App/Webpack development-server tree. The remaining suggested fix requires a breaking `react-scripts` resolution, so no forced upgrade was applied.
- Browser spot checks at 375px: verification, login, signup, and institute-registration pages render without horizontal overflow; their form labels are associated with controls.
- `git diff --check`: passed.

Not completed or not verifiable in this environment:

- There are no frontend test/spec files in the repository; React Testing Library route tests are not present. Full CRUD regression and two-institute cross-tenant tests remain outstanding.
- Lighthouse scores were not measured because a Lighthouse executable is unavailable here.
- Frontend dependency advisories remain a release risk and need a planned CRA/build-toolchain migration; the lockfile was not force-upgraded to a broken version.
- Brevo delivery, Razorpay fee/subscription checkout and webhook lifecycle, LiveKit room/media behavior, Cloudinary uploads, and external AI-provider responses require provider credentials and staging verification. Local UI/API implementation is not proof of provider operation.
- LiveKit attendance persistence and private document upload/download flows are not implemented.
- Lighthouse, production database recovery, migrations, deployment health, and production cross-tenant checks are not asserted by local tests. Render production startup also requires `JWT_SECRET` to be set in the Render environment; never set it in source control.

These results are a partial verification report, not release acceptance. Do not mark the SaaS implementation complete or production-ready until the blocked checks and provider/staging flows are verified.
