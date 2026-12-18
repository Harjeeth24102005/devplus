# 03 — System Architecture

## High-Level Architecture

DevPulse separates the React presentation layer (`client/`), the Express 5 REST & WebSocket API (`server/`), and MongoDB persistence (`server/config/db.js`).

```text
┌───────────────────────────────────────────────────────────────────────────┐
│                    React 19 + Vite Client (Port 5173)                     │
│  client/src/{assets, components, pages, services, hooks, context}         │
│  Editorial UI (#F5F2EB / #18181B / #1D4ED8) · Recharts · Socket.IO Client │
└───────────────────────────────┬───────────────────────────┬───────────────┘
                                │ REST API (/api/*)         │ WebSocket (JWT)
                                ▼                           ▼
┌───────────────────────────────────────────────────────────────────────────┐
│               Node.js + Express 5 Backend (Port 5000)                     │
│                                                                           │
│  server/app.js + server/server.js + server/config/db.js                   │
│  ├── routes/ + middleware/   (JWT auth, x-api-key auth, rate limits)      │
│  ├── controllers/            (REST handlers & Zod request validation)     │
│  ├── models/                 (14 Mongoose schemas with compound indexes)  │
│  └── utils/                  (Monitoring engine, website scanner,         │
│                               SSRF guard, AES-256-GCM cryptoVault,        │
│                               validateReport, pdfReportService,           │
│                               node-cron schedulerJob, Socket.IO rooms)    │
└───────────────────────────────┬───────────────────────────────────────────┘
                                │ Mongoose 9 ODM
                                ▼
┌───────────────────────────────────────────────────────────────────────────┐
│                        MongoDB (Atlas / Local)                            │
└───────────────────────────────────────────────────────────────────────────┘
```

## Key Architectural Flows

1. **On-Demand Website Scanning:** `POST /api/scans` queues a job in `scanJobManager.js` (bounded concurrency, per-user rate limit) and streams progress over Server-Sent Events (`GET /api/scans/:id/events`). Results run through `validateReport.js` before persisting to `WebsiteScan`.
2. **Scheduled URL & API Monitoring:** `monitoringController.js` resolves known API key prefixes via `server/config/apiProviders.json`, encrypts secrets via `cryptoVault.js`, and immediately runs `unifiedMonitorService.runCheck(...)`. Thereafter, `schedulerJob.js` polls due non-paused targets every minute via `node-cron`.
3. **Failure, Incident & Recovery Lifecycle:** Unexpected HTTP statuses (`4xx`/`5xx`), invalid JSON assertions, expired/invalid TLS certificates, or connection failures mark checks `Critical`, increment `consecutiveFailures`, open/update `Incident` + `IncidentActivity`, trigger `alertService`, emit live Socket.IO notifications, and auto-resolve when checks recover.

