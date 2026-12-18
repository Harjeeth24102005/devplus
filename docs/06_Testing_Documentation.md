# 06 — Testing Documentation

## Commands

Run tests from the repository root or per package:

```bash
# Backend Jest + Supertest suite (ephemeral mongodb-memory-server)
npm test --prefix server

# Frontend Jest + React Testing Library suite (jsdom)
npm test --prefix client

# Frontend Linter & Production Vite Build
npm run lint --prefix client
npm run build --prefix client
```

## Backend Test Suites (`server/tests/`)

1. `auth.test.js` — Registration, duplicate email conflict (`409`), password policy enforcement, JWT login/logout/expiry (`401`), profile updates, onboarding tutorial state persistence.
2. `applications.test.js` — Application CRUD, one-time `dp_live_...` API key display, SHA-256 verification, rotation, ownership isolation, pause/activate.
3. `events.test.js` — `x-api-key` validation, event payload validation, filtering/pagination, combined `MonitoringCheck` log exposure.
4. `incidents.test.js` — Error-rate automatic incident detection, duplicate suppression, assignment, investigation notes, status transitions, `IncidentActivity` timeline, resolution.
5. `dashboard.test.js` — Genuine MongoDB aggregations, empty-account zeroed stats, range filtering, health computation.
6. `scans.test.js` — SSRF rejection, scan queuing/report creation, pagination, ownership checks, delete scan.
7. `scannerAccuracy.test.js` — Local HTTP/HTTPS test server verification covering HSTS, `nosniff`, CSP vs `CSP-Report-Only`, clickjacking via `X-Frame-Options` vs CSP `frame-ancestors`, zero-image `NOT_APPLICABLE`, SPA hash routes, HTTP-to-HTTPS redirect probe, expired/near-expiry certificates, DNS failure `NOT_VERIFIED`, private IP rejection, redirect loops, oversized bodies, PDF export, and `validateReport` invariants.
8. `monitoring.test.js` — SSRF rejection (`169.254.169.254`), AES-256-GCM secret encryption/masking, direct API key prefix auto-resolution (`nvapi-...`, `xai-...`, rejecting unrecognized prefix), latency anomaly math (`< 5` checks -> `Insufficient Data`, `>= 5` checks baseline), JSON validation, HTTP `403` immediate incident opening (`consecutiveFailureThreshold: 1`), consecutive failure incident creation & automatic recovery, maintenance window suppression.
9. `operations.test.js` — Password reset tokens, aggregated reports & CSV export, public status page secret stripping, service dependency alerts, and `traceId` span grouping.

## Frontend Test Suites (`client/tests/`)

1. `AppPages.test.jsx` — Login error handling, registration password validation, dashboard metrics & empty/error states, health `Insufficient Data` rendering, Not Found page.
2. `Enhancements.test.jsx` — Onboarding tutorial 6-step navigation & Skip persistence, Website Scanner page form/report metrics, Settings Restart Tutorial action, Event Logs + Incidents array response rendering, Add Scheduled Monitor modal direct API key auto-fill (`xai-...`, `nvapi-...`) and unknown prefix helper.
3. `UpgradeModules.test.jsx` — Destructive HTTP method confirmation modal, absence of simulated demo controls in Settings, Forgot Password flow, Reports real empty state & CSV button, Public Status Page rendering.
4. `WebsiteScanner.test.jsx` — Report verdict rendering (`Looks healthy`, `Needs attention`, `Partially verified`), copy fix snippets & platform tabs, expandable technical details, scan comparison diff view, keyboard accessibility.

