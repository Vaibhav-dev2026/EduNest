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

- Backend unit tests: 20 passed, including tenant isolation, learning-resource access, entitlement limits, socket room scoping, institute-owner route permissions, provider-unavailable responses, Cloudinary URL edge cases, payment-attempt ownership, and legacy password migration checks.
- Backend syntax checks: passed for the changed controller, routes, auth, and server modules.
- Local API smoke tests: 15/15 passed, including authenticated classroom listing, student scheduling denial, subscription entitlements, profile media lookup, tenant selection/denial, and student self-scoping for student and fee lists. These use the configured local MongoDB and do not establish production behavior.
- Disposable local CRUD smoke test: 40/40 passed for course, teacher, batch, student, attendance, fee, and material create/read/update/delete paths where supported. Test fixtures are tenant-scoped and cleaned up; local API latency was p50 7 ms / p95 14 ms across 40 requests in the latest run. Run with `npm run test:crud` from `backend`.
- Frontend production build: passed with existing ESLint warnings.
- Backend production dependency audit: 0 vulnerabilities after updating the MongoDB driver to the patched 7.x release.
- Frontend production dependency audit: 0 vulnerabilities after moving build/test-only dependencies into `devDependencies`. Full development/build-tool audit still reports 42 transitive advisories, including one critical `websocket-driver` advisory in the legacy Create React App/Webpack toolchain; no forced `react-scripts` upgrade was applied.
- Cloudinary profile URLs now have unit coverage for wrong cloud, wrong asset path, URL transforms, query injection, and insecure protocol.
- Sitemap XML parses successfully; robots.txt excludes authenticated workspace routes from crawling.
- SEO is only a technical baseline: the SPA does not provide a public marketing landing page or server-rendered route-specific metadata/content, so search visibility and Lighthouse SEO scores are not established.
- Browser responsive checks: login, signup, forgot-password, email verification, and institute registration rendered at 320, 360, 375, 390, 414, 768, 1024, and 1440 CSS pixels with no document-level horizontal overflow. The forgot-password label association found during the audit was corrected. These are local browser checks, not a complete dashboard/device/browser matrix.
- Forgot-password UI now uses the backend OTP request/reset endpoints, validates the confirmation and minimum password length, and no longer claims a reset email was sent without making a request. The browser flow and mismatch validation were exercised with mocked API responses; actual OTP delivery still depends on the configured email provider.
- Optimized frontend bundle smoke measurement at 390px: local static `/login` DOMContentLoaded 419 ms / load 423 ms; local `/forgot-password` navigation with assets cached loaded in 174 ms. The local server did not gzip assets; the browser recorded about 1.53 MB transferred for JS/CSS and related resources, while CRA reports gzip estimates of 295.23 kB JS and 34.43 kB CSS. These are local diagnostics, not production/CDN performance or Lighthouse scores.
- `git diff --check`: passed.

Not completed or not verifiable in this environment:

- There are no frontend test/spec files in the repository; React Testing Library route tests are not present. The local CRUD run does not cover notices or prove two-institute cross-tenant isolation; those remain release gates.
- Lighthouse scores were not measured because a Lighthouse executable is unavailable here.
- The legacy CRA build-tool dependency advisories remain a build-environment risk and need a planned build-toolchain migration; runtime frontend dependencies audit clean.
- Brevo delivery, Razorpay fee/subscription checkout and webhook lifecycle, LiveKit room/media behavior, Cloudinary uploads, and external AI-provider responses require provider credentials and staging verification. Local UI/API implementation is not proof of provider operation.
- LiveKit attendance persistence and private document upload/download flows are not implemented.
- Production was probed on 2026-12-31: the known Render root health endpoint returns HTTP 200, but `/livekit/sessions`, `/storage/cloudinary/profile`, and `/subscriptions/cancel` return HTTP 404. The known Vercel URL returns HTTP 200 but serves a frontend bundle without the current classroom/billing screens; its sitemap path returns the app HTML rather than XML. The current checkout contains those routes/features and a valid sitemap, so the hosted services are not serving this commit and must be redeployed before release.
- Lighthouse, production database recovery, migrations, production cross-tenant checks, and provider checkout are not asserted by local tests. Confirm `JWT_SECRET`, MongoDB connectivity, CORS, and all required provider variables in the hosting dashboards; never place secrets in source control.

These results are a partial verification report, not release acceptance. Do not mark the SaaS implementation complete or production-ready until the blocked checks and provider/staging flows are verified.
