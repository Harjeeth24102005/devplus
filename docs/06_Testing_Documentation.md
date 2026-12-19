# 06 — Testing Documentation

DevPulse includes automated backend and frontend test suites, static code linting, and a production build check to verify that all features work accurately using real logic and without relying on fake data.

## How to Run the Checks

From the `devplus/` project root directory, the backend integration tests can be run using `npm test --prefix server`. This executes Jest and Supertest against an isolated in-memory MongoDB 6.0.16 server managed by `mongodb-memory-server`. Frontend component and page tests can be run using `npm test --prefix client`, which executes Jest with React Testing Library and `jsdom`. Code quality and production bundling can be checked with `npm run lint --prefix client` and `npm run build --prefix client`.

## Verified Test Results

After the final project restructuring and bug fixes, all automated verification checks ran and passed cleanly. The backend Jest suite completed with all 9 test suites and all 35 tests passing. The frontend Jest suite completed with all 4 test suites and all 22 tests passing. Running `oxlint` across 52 client files reported 0 errors, and `vite build` successfully compiled the production bundle into `client/dist/`.

## What the Backend Tests Cover

The backend test files located in `server/tests/` test real Express routes, middleware, models, and services. Specifically, `auth.test.js` verifies user registration, duplicate email conflict handling, password strength checks, JWT login and expiration, profile updates, and tutorial state persistence. `applications.test.js` covers application CRUD, one-time API key generation, key rotation, and user ownership checks. `events.test.js` tests API key authentication on event ingestion, payload validation, pagination, and inclusion of `MonitoringCheck` logs. `incidents.test.js` tests automatic error-rate incident detection, duplicate suppression, assignment, investigation notes, status changes, and resolution.

Further backend coverage includes `dashboard.test.js`, which checks that empty accounts report zero values and real aggregations update as records are added. `scans.test.js` and `scannerAccuracy.test.js` spin up controlled local HTTP and HTTPS test servers to verify real behavior for HSTS, `X-Content-Type-Options`, Content-Security-Policy versus Report-Only policies, clickjacking headers, zero-image handling, SPA hash routes, HTTP-to-HTTPS redirect probes, expired and near-expiry certificates, DNS failures returning `NOT_VERIFIED`, private IP rejection, redirect loops, oversized payloads, PDF export, and report self-validation invariants. `monitoring.test.js` verifies SSRF blocking on cloud metadata IPs, AES-256-GCM encryption and masking, direct API key prefix matching for `nvapi-` and `xai-`, statistical anomaly math, immediate HTTP 403 incident creation, automatic recovery on HTTP 200, and maintenance window suppression. Finally, `operations.test.js` verifies password reset tokens, CSV reports, public status page secret stripping, dependency impact alerts, and trace span correlation.

## What the Frontend Tests Cover

The frontend test files located in `client/tests/` test real user interactions in React components and pages while mocking network calls deterministically. `AppPages.test.jsx` verifies login error banners, registration password checks, dashboard states, `Insufficient Data` health badges, and the 404 screen. `Enhancements.test.jsx` tests the 6-step onboarding tutorial, Website Scanner form and report display, tutorial restart in Settings, Event Logs and Incidents list rendering, and direct API key auto-fill for `xai-` and `nvapi-` keys. `UpgradeModules.test.jsx` tests destructive HTTP method confirmation dialogs, empty report states, Forgot Password navigation, and public status pages. `WebsiteScanner.test.jsx` verifies report verdict messages, copyable fix snippets, expandable technical evidence panels, scan diff comparisons, and keyboard accessibility.
