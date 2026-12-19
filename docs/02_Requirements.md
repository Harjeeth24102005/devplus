# 02 — Project Requirements

This document explains what DevPulse must do in plain language and shows how each requirement is implemented in the project.

---

## 1. Core User Features

| Feature | What It Must Do (Simple Explanation) | Implemented In |
| --- | --- | --- |
| **User Accounts & Login** | Let users sign up, log in securely with JWT tokens, update profile/password, reset forgotten passwords, and view a first-time tutorial. | `server/controllers/authController.js`, `client/src/pages/LoginPage.jsx`, `RegisterPage.jsx` |
| **Website Checker** | Scan any public URL for uptime, HTTP status, speed, SSL certificate, security headers, HTML SEO tags, and broken internal links—and export reports as PDF/JSON/Markdown. | `server/utils/websiteScannerService.js`, `client/src/pages/WebsiteScannerPage.jsx` |
| **Scheduled API & URL Monitoring** | Check websites and REST APIs automatically on a schedule. Support pasting API keys directly, custom headers/body, and JSON checks. | `server/controllers/monitoringController.js`, `server/utils/unifiedMonitorService.js`, `client/src/pages/ApplicationsPage.jsx` |
| **Real Event Logs** | Show real events from connected backend apps (`POST /api/events`) and scheduled API/URL monitor checks with search, filters, and pagination. | `server/controllers/eventController.js`, `client/src/pages/EventsPage.jsx` |
| **Automatic Incidents** | Open an incident automatically when a monitored endpoint fails (`4xx`/`5xx`, invalid JSON, bad SSL, timeout) or an app exceeds its error-rate limit, prevent duplicate open incidents, and auto-resolve when healthy again. | `server/utils/unifiedMonitorService.js`, `server/utils/incidentDetectionService.js`, `client/src/pages/IncidentsPage.jsx` |
| **Reports, Alerts & Status Pages** | View real uptime/latency reports, export CSV, configure alert rules, manage maintenance windows, and publish clean public status pages (`/status/:slug`). | `server/controllers/reportController.js`, `alertController.js`, `statusPageController.js` |

---

## 2. Accuracy & Honest-Data Rules

1. **Zero Dummy Data:** No hardcoded dashboard metrics, fake incidents, or random chart values. Empty accounts display `0` and `Insufficient Data`.
2. **Evidence-Based Scanning:** Every Website Checker result shows the observed value, expected rule, and command to verify it yourself (`curl`).
3. **Self-Checking Reports (`validateReport.js`):** Before saving or displaying a website scan, the server verifies that summary totals match the check list and no `MISSING` check is accidentally marked `PASS`.

---

## 3. Security Requirements

- **Password Security:** Passwords are hashed with `bcryptjs` (never stored in plain text).
- **API Secret Protection:** API keys pasted for monitoring are encrypted in MongoDB using **AES-256-GCM** (`server/utils/cryptoVault.js`) and shown only in masked form (like `••••dUcU`). Application `dp_live_...` keys are stored as one-way **SHA-256** hashes.
- **SSRF Protection (`server/utils/ssrfGuard.js`):** Blocks scans/checks targeting `localhost`, private network IPs (`10.x.x.x`, `172.16.x.x`, `192.168.x.x`), cloud metadata (`169.254.169.254`), and unsafe redirects.
- **User Isolation:** Every API route checks `req.user._id` so users can view and edit only their own monitors, scans, events, and incidents.
