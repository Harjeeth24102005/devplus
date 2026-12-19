# 07 — Code0 Usage

## How Code0 Was Used in This Project

**Code0** (`frigga.code0` VS Code extension) was used directly inside Visual Studio Code while testing the DevPulse website and making small, targeted improvements across the project.

---

## Summary of Real Activities Performed

1. **Testing the DevPulse Website & Scanner Accuracy**
   - Used Code0 inside VS Code while testing live website scans on **Website Checker** and verifying automated backend/frontend test runs (`Jest`, `Supertest`, and `React Testing Library`).
   - Verified that website scan reports reflect actual HTTP responses, TLS certificates, and raw headers rather than placeholder or hardcoded results.

2. **Minor Bug Fixes & Improvements**
   - **Direct API Key Input (`Apps & APIs`):** Added support for pasting common API keys directly (such as `xai-...` for xAI Grok and `nvapi-...` for NVIDIA) and fixed the empty endpoint placeholder so users aren't misled before selecting or entering a URL.
   - **Real Events & Incident Creation:** Fixed `unifiedMonitorService.js` so real HTTP `4xx`/`5xx` API errors (such as `403` permission/credit errors) register as `Critical` failures, save real error details to **Event Logs**, and automatically create real **Incidents**.
   - **Folder Cleanup & Documentation:** Cleaned up unused starter files (`client/README.md`, default Vite logos, empty folders) and organized backend, frontend, and `docs/` into a clear standard MERN structure.

---

## Verification After Changes

All edits were independently verified by running:
- `npm test --prefix server` → **9/9 suites, 35/35 tests passed**
- `npm test --prefix client` → **4/4 suites, 22/22 tests passed**
- `npm run lint --prefix client` → **0 errors**
- `npm run build --prefix client` → **production build succeeded**
