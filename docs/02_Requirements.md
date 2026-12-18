# 02 — Functional & Non-Functional Requirements

## 1. Functional Requirements

| Module | Requirement | Status |
| --- | --- | --- |
| Authentication | Registration, login, JWT protection, profile update, password change, forgot/reset token flow (`SHA-256` hashed), onboarding tutorial persistence | Implemented |
| Website URL Scanner | Real HTTP/HTTPS requests, 3-sample `hrtime` timings, redirect chain (max 5 hops) + port 80 HTTPS upgrade probe, TLS inspection, raw security headers, HTML/SEO checks, up to 25 same-origin links, SSE live progress, self-validation (`validateReport`), JSON/Markdown/PDF export, scan history & diff | Implemented |
| Unified Monitoring (`URL` & `API`) | CRUD targets, direct API key provider auto-detection (`xai-`, `nvapi-`, `sk-`, `gsk_`, `AIza`, `ghp_`, `sk-or-`, `hf_`, `sk_live_`), immediate check on creation, pause/resume, manual `Check Now` & cancellation, consecutive failure threshold (`default: 1`), JSON field assertions, maintenance suppression | Implemented |
| Application Telemetry | Register applications, one-time `dp_live_...` API key + rotation, `POST /api/events` ingestion via `x-api-key`, trace span grouping via `traceId`, searchable & paginated event log combining app telemetry + monitoring check results | Implemented |
| Incident Management | Automatic incident creation for consecutive check failures (`4xx`/`5xx`/SSL/JSON/network) or telemetry error-rate threshold breaches, duplicate prevention via `fingerprint`, status triage (`Open`, `Investigating`, `In Progress`, `Resolved`), assignment, timeline audit (`IncidentActivity`), automatic recovery resolution | Implemented |
| Operations & Reporting | Real-time Socket.IO events, statistical latency anomaly detection (`>= 5` checks), custom alert rules & Nodemailer notifications, service dependency impact alerts, shareable public status pages (`/status/:slug`), CSV report export | Implemented |

## 2. Security & Reliability Requirements

- **SSRF Protection (`server/utils/ssrfGuard.js`):** Allows only `http:` and `https:`, rejects embedded URL credentials and local/internal hostnames, resolves DNS before connecting, pins outbound TCP/TLS sockets to validated public IPs, blocks loopback/RFC 1918/CGNAT/link-local/cloud metadata (`169.254.169.254`) IPv4 & IPv6 ranges, and re-validates every redirect destination.
- **Zero-False-Positive & Self-Validation (`server/utils/validateReport.js`):** Never converts `NOT_VERIFIED`, `NOT_APPLICABLE`, or `ERROR` into `PASS` or `ISSUE`; verifies summary totals, rule consistency, header parity, timing inequalities (`dns + tcp + tls <= ttfb <= total`), and certificate date validity before saving or returning reports.
- **Credential Hygiene:** Passwords hashed with `bcryptjs`; API keys hashed with `SHA-256`; endpoint bearer/API credentials encrypted with `AES-256-GCM`; sensitive fields excluded via Mongoose `select: false`.

