# 05 — API Documentation

- **Base URL:** `http://localhost:5000/api`
- **Envelope:** `{ "success": true | false, "message": "...", "data": ... }`

## 1. Health & Authentication (`/api/health`, `/api/auth`)

| Method | Endpoint | Auth | Notes |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | API & MongoDB connection state |
| `POST` | `/auth/register` | Public | Create user account & issue JWT |
| `POST` | `/auth/login` | Public | Authenticate user & issue JWT |
| `POST` | `/auth/forgot-password` | Public | Issue single-use SHA-256 hashed reset token |
| `POST` | `/auth/reset-password` | Public | Verify reset token & update password |
| `POST` | `/auth/logout` | JWT | Logout current session |
| `GET` | `/auth/me` | JWT | Current user profile, role & preferences |
| `PATCH` | `/auth/profile` | JWT | Update profile, theme, thresholds, notifications |
| `PATCH` | `/auth/password` | JWT | Change password |
| `PATCH` | `/auth/tutorial` | JWT | Persist `tutorialCompleted`, `tutorialSkipped`, or `restart` |

## 2. Website URL Scanner (`/api/scans`)

| Method | Endpoint | Auth | Notes |
| --- | --- | --- | --- |
| `POST` | `/scans` | JWT | Queue SSRF-guarded scan `{ url, maxPages }`, returns `{ scanId }` |
| `GET` | `/scans` | JWT | Paginated user scan history (`?url=&search=&page=&limit=`) |
| `GET` | `/scans/:id` | JWT | Full scan report (`checks`, `summary`, `verdict`, `timings`, `tls`, `crawl`, `validation`) |
| `GET` | `/scans/:id/events` | JWT (`?token=`) | SSE live progress stream (`dns` -> `connecting` -> `certificate` -> `headers` -> `html` -> `crawl` -> `done`) |
| `GET` | `/scans/:id/export` | JWT | Download report in `?format=json|md|pdf` |
| `DELETE` | `/scans/:id` | JWT | Delete a scan report |

## 3. Unified URL & API Monitoring (`/api/monitoring`, `/api/api-targets`)

| Method | Endpoint | Auth | Notes |
| --- | --- | --- | --- |
| `GET` | `/monitoring` | JWT | List monitors (`?type=url|api&status=&search=`) |
| `POST` | `/monitoring` | JWT | Create monitor (auto-resolves known API key prefixes via `server/config/apiProviders.json`, encrypts secrets, executes immediate check outside tests) |
| `GET` | `/monitoring/:id` | JWT | Target config, latest 25 checks, latency delta comparison & incidents |
| `PUT` | `/monitoring/:id` | JWT | Update monitor config or replace/clear secret |
| `PATCH` | `/monitoring/:id/pause` | JWT | Pause or resume scheduled checks |
| `POST` | `/monitoring/:id/check` | JWT | Run manual check immediately |
| `POST` | `/monitoring/:id/cancel` | JWT | Cancel in-flight manual check |
| `GET` | `/monitoring/:id/checks` | JWT | Paginated historical checks |
| `DELETE` | `/monitoring/:id` | JWT | Remove monitor, check history, and alert rules |

## 4. Connected Applications, Telemetry & Traces (`/api/applications`, `/api/events`, `/api/traces`)

| Method | Endpoint | Auth | Notes |
| --- | --- | --- | --- |
| `GET` | `/applications` | JWT | List registered applications (masked key preview only) |
| `GET` | `/applications/health` | JWT | Calculated health status (`Insufficient Data` when empty) |
| `POST` | `/applications` | JWT | Register application; returns one-time `dp_live_...` API key |
| `POST` | `/applications/:id/regenerate-key` | JWT | Rotate application API key |
| `PATCH` | `/applications/:id/monitoring` | JWT | Activate or pause telemetry ingestion |
| `POST` | `/events` | `x-api-key` | Submit application event (`eventType`, `endpoint`, `method`, `statusCode`, `responseTime`, `traceId`, `message`) |
| `GET` | `/events` | JWT | Combined application telemetry events + `MonitoringCheck` logs with search, filter, sort & pagination |
| `GET` | `/traces` / `/traces/:id` | JWT | Distributed request trace sequences grouped by `traceId` |

## 5. Dashboard, Incidents, Alerts, Reports & Operations

- `GET /api/dashboard/overview?range=1h|24h|7d|30d`
- `GET /api/incidents`, `POST /api/incidents`, `GET /api/incidents/:id`, `PATCH /api/incidents/:id`
- `GET /api/reports?range=24h|7d|30d|all`, `GET /api/reports/export`
- `GET /api/alerts/rules`, `POST /api/alerts/rules`, `PUT /api/alerts/rules/:id`, `DELETE /api/alerts/rules/:id`, `GET /api/alerts/notifications`
- `GET /api/status-pages`, `POST /api/status-pages`, `GET /api/status-pages/public/:slug`
- `GET /api/dependencies`, `POST /api/dependencies`, `DELETE /api/dependencies/:id`
- `GET /api/maintenance`, `POST /api/maintenance`, `DELETE /api/maintenance/:id`

