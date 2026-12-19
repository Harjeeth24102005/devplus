# 06 — Testing Documentation

All tests verify genuine application logic with zero fake dashboard numbers.

---

## 1. Commands to Run All Checks

Run these commands from inside the `devplus/` project folder:

```bash
# 1. Run backend API & scanner tests (Jest + Supertest + mongodb-memory-server)
npm test --prefix server

# 2. Run frontend UI tests (Jest + React Testing Library)
npm test --prefix client

# 3. Run code linter and production Vite build
npm run lint --prefix client
npm run build --prefix client
```

---

## 2. Actual Verified Test Results

| Check | Scope | Observed Result |
| --- | --- | --- |
| **Backend Jest Suite** | 9 test files (`auth`, `applications`, `events`, `incidents`, `dashboard`, `scans`, `scannerAccuracy`, `monitoring`, `operations`) | **9/9 suites passed, 35/35 tests passed** |
| **Frontend Jest Suite** | 4 test files (`AppPages`, `Enhancements`, `UpgradeModules`, `WebsiteScanner`) | **4/4 suites passed, 22/22 tests passed** |
| **Frontend Linter (`oxlint`)** | 52 source files | **0 errors** (36 non-blocking React hook/fast-refresh warnings) |
| **Production Build (`vite build`)** | Full React client bundle | **Succeeded** (`client/dist/` built cleanly) |

---

## 3. What Each Test Suite Verifies

### Backend (`server/tests/`)
1. **`auth.test.js`:** User signup, duplicate email blocking (`409`), password rules, JWT login/logout/expiry, profile updates, and tutorial persistence.
2. **`applications.test.js`:** App registration, one-time API key visibility, key rotation, owner isolation, pause/activate.
3. **`events.test.js`:** `x-api-key` validation, invalid payload rejection, filtering/pagination, and combined `MonitoringCheck` event listing.
4. **`incidents.test.js`:** Automatic incident creation on error-rate threshold breach, duplicate prevention, status transitions, notes, and resolution.
5. **`dashboard.test.js`:** Zero counts on empty databases, real MongoDB metric aggregations, and date filters.
6. **`scans.test.js`:** SSRF IP rejection, scan creation, history pagination, ownership protection, and scan deletion.
7. **`scannerAccuracy.test.js`:** Controlled local HTTP/HTTPS servers verifying HSTS, `nosniff`, CSP vs `CSP-Report-Only`, clickjacking via `X-Frame-Options` vs CSP `frame-ancestors`, zero-image `NOT_APPLICABLE`, SPA hash routes, HTTP-to-HTTPS redirect checks, expired/near-expiry SSL certificates, DNS failure `NOT_VERIFIED`, private IP blocking, redirect loops, oversized payloads, PDF export, and `validateReport.js` rules.
8. **`monitoring.test.js`:** Private/metadata IP rejection (`169.254.169.254`), AES-256-GCM secret encryption & masking, direct API key prefix matching (`nvapi-...`, `xai-...`), statistical latency anomaly checks (`< 5` checks → `Insufficient Data`), HTTP `403` incident creation, automatic recovery on `200 OK`, and maintenance window suppression.
9. **`operations.test.js`:** Password reset tokens, report CSV export, public status page secret stripping, dependency alerts, and `traceId` correlation.

### Frontend (`client/tests/`)
1. **`AppPages.test.jsx`:** Login/Register validation, Dashboard states, `Insufficient Data` badge rendering, and 404 page.
2. **`Enhancements.test.jsx`:** Interactive 6-step onboarding tutorial, Website Scanner metrics, Settings tutorial restart, Events/Incidents list rendering, and direct API key auto-fill (`xai-...`, `nvapi-...`).
3. **`UpgradeModules.test.jsx`:** Destructive HTTP method confirmation modal, real empty report states, Forgot Password flow, and Public Status Page rendering.
4. **`WebsiteScanner.test.jsx`:** Verdict states (`Looks healthy`, `Needs attention`, `Partially verified`), copy fix snippets, expandable evidence panels, scan diff comparison, and keyboard navigation.
