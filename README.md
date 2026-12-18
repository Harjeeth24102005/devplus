# DevPulse — Website, API Monitoring & Incident Management Platform

DevPulse is a full-stack MERN (**MongoDB, Express.js, React, Node.js**) monitoring and incident management platform built for the **Frigga Cloud Software Developer Intern technical assessment**.

Every metric, chart, health badge, trace timeline, and incident record comes strictly from genuine server-side checks or telemetry events sent by connected applications—there are **no sample seeds, fake generators, or hardcoded dashboard numbers**.

---

## 1. Problem Statement & Objectives

Modern web applications break across three surfaces: public availability/TLS configuration, REST API contract regressions, and internal backend request failures. DevPulse centralizes all three into one flat, distraction-free workspace:

- **Unified URL & API Monitoring (`/monitoring`, `/api-monitoring`):** Scheduled HTTP/HTTPS availability, latency thresholds, TLS certificate validation & expiration alerts, custom request headers, AES-256-GCM encrypted endpoint credentials, JSON response validation rules, retry policies, check cancellation, and destructive-method safety confirmations.
- **Website URL Scanner (`/scanner`):** On-demand SSRF-hardened inspection of public websites for reachability, HTTP status, response time, TLS certificate health, and same-origin internal broken/skipped links.
- **Deep Application Telemetry (`/applications`, `/events`, `/traces`):** SHA-256 hashed `x-api-key` ingestion (`POST /api/events`) with real-time Socket.IO updates, `traceId` request sequence correlation, and error-rate incident detection.
- **Automated Incidents & Recovery (`/incidents`):** Opens incidents when error thresholds or consecutive failure limits are breached (avoiding duplicate active incidents), supports assignment/notes/audit trails, and automatically resolves target incidents upon healthy recovery.
- **Explainable Statistical Anomaly Detection:** Uses moving average and standard deviation over historical checks; displays `Insufficient Data` whenever fewer than 5 historical checks exist.
- **Operations Suite:** Custom alert rules + Nodemailer notifications (`/alerts`), planned maintenance windows (`/maintenance`), service dependency impact mapping (`/dependencies`), CSV reports (`/reports`), and shareable public status pages (`/status-pages`, `/status/:slug`).

---

## 2. Technology Stack

- **Frontend:** React 19, Vite 8, JavaScript, Tailwind CSS v4, React Router v7, Axios, Recharts, Lucide React, Socket.IO Client (`#F5F2EB` warm off-white, `#18181B` charcoal ink, `#1D4ED8` sharp cobalt editorial design system).
- **Backend:** Node.js, Express 5, Mongoose 9, JWT, `bcryptjs`, Zod, Axios, Node `http`/`https`, Socket.IO, `node-cron`, `nodemailer`, `helmet`, `express-rate-limit`.
- **Database:** MongoDB Atlas (or local MongoDB).
- **Testing & Linting:** Jest, Supertest, `mongodb-memory-server`, React Testing Library, `oxlint`.

---

## 3. Folder Structure

```text
devplus/
├── client/                     # React Frontend
│   ├── public/
│   └── src/
│       ├── assets/
│       ├── components/
│       ├── pages/
│       ├── services/
│       ├── hooks/
│       ├── context/
│       ├── App.jsx
│       └── main.jsx
│
├── server/                     # Node.js Backend
│   ├── config/
│   │   └── db.js
│   ├── controllers/
│   ├── models/
│   ├── routes/
│   ├── middleware/
│   ├── utils/
│   └── server.js
│
├── docs/                       # Project Documentation
│   ├── 01_Project_Overview.md
│   ├── 02_Requirements.md
│   ├── 03_System_Architecture.md
│   ├── 04_Database_Design.md
│   ├── 05_API_Documentation.md
│   ├── 06_Testing_Documentation.md
│   ├── 07_Code0_Usage.md
│   └── 08_Known_Limitations.md
│
├── screenshots/                # Application Screenshots
├── .gitignore
├── README.md
└── package.json
```

---

## 4. Installation & Environment Setup

### Prerequisites
- Node.js 18+ and npm
- MongoDB Atlas connection string or local MongoDB instance

### Install Dependencies

```bash
npm run install:all
```

### Configure Environment Variables

1. Copy `server/.env.example` to `server/.env`:
   - `PORT=5000`
   - `MONGODB_URI=<your-mongodb-connection-string>`
   - `JWT_SECRET=<long-random-secret>`
   - `CREDENTIALS_ENCRYPTION_KEY=<32+ char key for AES-256-GCM API secret encryption>`
   - `CLIENT_URL=http://localhost:5173`
   - Optional SMTP settings (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`) for Nodemailer alert emails and password reset delivery.
2. Copy `client/.env.example` to `client/.env` (`VITE_API_URL=http://localhost:5000/api`, `VITE_SOCKET_URL=http://localhost:5000`).

---

## 5. Running the Application

Run both frontend (`http://localhost:5173`) and backend (`http://localhost:5000`) concurrently from the repository root:

```bash
npm run dev
```

Or run individually:

```bash
npm run dev:server
npm run dev:client
```

### Sending Telemetry from an External Application

1. Sign up and register an application in **Apps & APIs → Backend Telemetry Apps**, then copy the one-time API key (`dp_live_...`).
2. Send telemetry events directly to `POST http://localhost:5000/api/events` with header `x-api-key: dp_live_your_key` using the Node.js integration snippet displayed inside the UI.

---

## 6. Testing

```bash
npm test --prefix server
npm test --prefix client
npm run lint --prefix client
npm run build --prefix client
```

Detailed coverage and notes are documented in [`docs/06_Testing_Documentation.md`](docs/06_Testing_Documentation.md), API contracts in [`docs/05_API_Documentation.md`](docs/05_API_Documentation.md), and architecture details in [`docs/03_System_Architecture.md`](docs/03_System_Architecture.md).

---

## 7. Security & Known Limitations

- **SSRF Defense:** Outbound checks resolve DNS prior to connecting and block loopback, RFC 1918 private subnets, CGNAT, link-local / cloud metadata IPs (`169.254.169.254`), and unsafe redirects.
- **Credential Masking:** API monitoring tokens are encrypted at rest with AES-256-GCM and never returned in plaintext or on public status pages.
- See [`docs/08_Known_Limitations.md`](docs/08_Known_Limitations.md) for complete scope and operational boundaries.

---

## 8. Code0 VS Code Extension Usage

The repository includes [`docs/07_Code0_Usage.md`](docs/07_Code0_Usage.md) documenting genuine development and debugging activities performed with the `frigga.code0` VS Code extension.

---

## 9. Website Checker (`v2.0.0`): How It Works, Statuses & Limits

### How the Website Checker Works
1. **SSRF Validation & Normalization:** Bare domains (`example.com`) default to `https://`. Outbound DNS resolution occurs upfront, blocking loopback, private IPv4/IPv6, link-local, cloud metadata (`169.254.169.254`), and embedded credentials, and re-validating every redirect hop (maximum 5 hops).
2. **Async Queue & SSE Progress:** `POST /api/scans` queues a job (`max 3 concurrent scans`, per-user limit `10/hour`) and returns `{ scanId }`. The UI listens on `GET /api/scans/:id/events` (`text/event-stream`) for live `DNS -> Connecting -> Certificate -> Headers -> HTML -> Crawl` updates.
3. **3-Sample Timings & Size Accounting:** Uses Node `http`/`https` with `process.hrtime.bigint()` across 3 fresh socket samples to measure cold DNS/TCP/TLS (sample 1) and median/min/max TTFB and total response time, compressed vs decoded payload bytes (`2 MB` body cap, `10s` per-request timeout), plus an isolated port 80 HTTP-to-HTTPS redirect probe.
4. **TLS Socket Inspection:** Calls `socket.getPeerCertificate(true)`, `tls.checkServerIdentity()`, and `socket.getProtocol()`, checking expiry thresholds (`expired` / hostname mismatch => `ISSUE`, `<14d` => `WARNING`, `<30d` => `INFO`) and flagging protocols below TLS 1.2.
5. **Strict Security Header Validation & Raw Evidence:** Captures verbatim `res.rawHeaders` alongside normalized `res.headers` across Required (`HSTS`, `X-Content-Type-Options`, `Clickjacking`), Recommended (`CSP` & `CSP-Report-Only`, `Referrer-Policy`, `Permissions-Policy`), and Advanced (`COOP`, `COEP`, `CORP`) tiers.
6. **HTML, SPA & Internal Link Crawl:** Parses HTML via `cheerio` (`doctype`, `lang`, `title`, `meta description`, `viewport`, `canonical`, `img alt` attribute check, active/media mixed content), detects client-side SPA shells (optional `ENABLE_RENDERED_CHECKS=true` Playwright capture), and crawls up to 25 same-origin links with HEAD/GET fallback while listing hash routes (`#/about`) separately.
7. **Self-Validation (`validateReport`):** Verifies bucket sums (`summary.total === checks.length`), prevents `MISSING` + `PASS`, re-evaluates `PASS` checks cleanly, enforces header-table/checklist status parity, verifies `dns + tcp + tls <= ttfb <= total`, and verifies TLS `daysLeft` / `validFrom < validTo` before saving or sending.

### Check Status Definitions
| Status | Meaning |
| --- | --- |
| `PASS` | Check ran cleanly and observed value satisfied the expected rule. |
| `ISSUE` | Required check failed or observed value poses a concrete reliability/security gap (missing required headers, broken link, expired/mismatched cert, mixed content). |
| `WARNING` | Recommended hardening gap (`CSP`, `Referrer-Policy`, `Permissions-Policy`, `CSP-Report-Only` unenforced), near-expiry cert (`< 14 days`), or slow latency. |
| `INFO` | Informational observation such as advanced optional headers not set (`COOP`/`COEP`/`CORP`), SPA hash routes, or certificate expiring in 14–29 days. |
| `NOT_APPLICABLE` | Check does not apply to this page (e.g. image alt-text when `0` images exist, HSTS on plain HTTP, HTML checks on JSON/binary). |
| `NOT_VERIFIED` | Check could not complete due to DNS failure, timeout, unreachable host, or decompression error — never falsely reported as healthy or failing. |

### Overall Verdicts
- **Looks healthy:** Zero issues, zero warnings, and zero unverified checks.
- **Needs attention:** All checks completed, and at least one `ISSUE` or `WARNING` was detected.
- **Partially verified:** One or more checks returned `NOT_VERIFIED` (shown even if all completed checks passed).

### Known Limits
- **Single-Point Public Scan:** Results come from one backend location and one point in time.
- **CDN / Header Variance:** Response headers, caching, and latency can differ by region, CDN edge node, or `User-Agent`.
- **No Private Backend Visibility:** The public checker inspects only publicly reachable HTTP/TLS responses and cannot read private server logs or internal routes.
