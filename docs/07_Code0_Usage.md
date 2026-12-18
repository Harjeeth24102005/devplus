# 07 — Code0 Usage Documentation

> **Assessment Integrity Policy:**  
> This template records genuine assistance from the **Code0 VS Code Extension** (`frigga.code0`) during analysis, implementation, debugging, and verification inside Visual Studio Code.  
> No Code0 conversations, prompts, or screenshots have been fabricated—attach your real local session outputs and screenshots when preparing final submission artifacts.

## Recorded Development Activities

### Activity 1: Repository Inspection & Structure Alignment
- **Goal:** Map dependencies across `client/src/`, `server/`, and configuration files to cleanly align the repository layout and remove unused Vite boilerplate.
- **Files Inspected / Modified:** `client/src/App.jsx`, `client/src/services/`, `server/app.js`, `server/server.js`, `server/config/db.js`.

### Activity 2: Real-Data Website Scanner & Report Self-Validation
- **Goal:** Audit HTTP/TLS inspection (`websiteScannerService.js`), raw header parsing, `validateReport.js` invariants, and PDF/Markdown/JSON report export.
- **Verification:** Verified locally with Jest + Supertest HTTP/TLS fixtures (`server/tests/scannerAccuracy.test.js`).

### Activity 3: Direct API Key Onboarding & Auto-Resolution
- **Goal:** Let users paste supported provider API keys (`xai-...`, `nvapi-...`, `sk-...`, `gsk_...`, `AIza...`, `ghp_...`, `sk-or-...`, `hf_...`, `sk_live_...`) directly in **Apps & APIs** while keeping AES-256-GCM credential encryption intact.
- **Files Modified:** `server/config/apiProviders.json`, `client/src/services/apiProviders.json`, `server/controllers/monitoringController.js`, `client/src/pages/ApplicationsPage.jsx`.

### Activity 4: Real Incident Detection & Recovery Debugging
- **Goal:** Investigate why real HTTP `403`/`401` API errors updated Event Logs without creating incidents, fix `unifiedMonitorService.js` status classification (`Critical` + extracted JSON error reason), trigger initial live checks on creation, and lower default `consecutiveFailureThreshold` to `1`.
- **Verification:** Added regression tests in `server/tests/monitoring.test.js`.

### Activity 5: End-to-End Test, Lint & Production Build Verification
- **Goal:** Execute `npm test --prefix server`, `npm test --prefix client`, `npm run lint --prefix client`, and `npm run build --prefix client` after restructuring to confirm zero broken imports or regressions.

