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

- Backend unit tests: 11 passed, including tenant isolation, payment-attempt ownership, and legacy password migration checks.
- Local API smoke tests: 10 passed, including tenant selection/denial and student self-scoping for student and fee lists. These use the configured local MongoDB and do not establish production behavior.
- Frontend production build: passed with existing ESLint warnings.
- Browser spot checks at 375px: verification, login, signup, and institute-registration pages render without horizontal overflow; their form labels are associated with controls.
- `git diff --check`: passed on the final staged change set.

Not completed or not verifiable in this environment:

- There are no frontend test/spec files in the repository; React Testing Library route tests are not present.
- Full CRUD regression, cross-tenant two-institute tests, production/staging checks, and destructive-path review have not been completed.
- Lighthouse scores were not measured because a Lighthouse executable is unavailable here.
- Real Brevo delivery, Razorpay checkout/webhook/subscription lifecycle, LiveKit classroom, Cloudinary private media, and external AI-provider flows require credentials and end-to-end implementation/verification.
- Production database recovery/configuration, deployment health, and production migration verification are not asserted by local tests.

These results are a partial verification report, not release acceptance. Do not mark the SaaS implementation complete or production-ready until the blocked checks and missing integrations are implemented and verified.
