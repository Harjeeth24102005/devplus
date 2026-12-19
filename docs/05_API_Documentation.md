# 05 — API Documentation

- **Base URL:** `http://localhost:5000/api`
- **Response Format:** Every endpoint returns `{ "success": true | false, "message": "...", "data": ... }`
- **Authentication:** Protected endpoints require `Authorization: Bearer <your_jwt_token>`. External telemetry ingestion uses `x-api-key: dp_live_...`.

---

## 1. Health & Account Endpoints

| Method | URL | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Confirms the Express API and MongoDB database are connected |
| `POST` | `/auth/register` | Public | Create a new user account |
| `POST` | `/auth/login` | Public | Sign in and get a JWT token |
| `POST` | `/auth/forgot-password` | Public | Request a single-use password reset token |
| `POST` | `/auth/reset-password` | Public | Reset password using a valid token |
| `GET` | `/auth/me` | JWT | Get logged-in user details and preferences |
| `PATCH` | `/auth/profile` | JWT | Update profile settings and thresholds |
| `PATCH` | `/auth/password` | JWT | Change password |
| `PATCH` | `/auth/tutorial` | JWT | Save tutorial state (`completed`, `skipped`, or `restart`) |

---

## 2. Website Checker (`/api/scans`)

| Method | URL | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/scans` | JWT | Start a real website scan (`{ url, maxPages }`) — returns `{ scanId }` |
| `GET` | `/scans` | JWT | View your scan history (`?search=&page=&limit=`) |
| `GET` | `/scans/:id` | JWT | Read full scan report (timings, TLS, headers, HTML, internal links) |
| `GET` | `/scans/:id/events` | JWT (`?token=`) | Live progress stream (SSE) while a scan runs |
| `GET` | `/scans/:id/export` | JWT | Download the scan report (`?format=pdf`, `json`, or `md`) |
| `DELETE` | `/scans/:id` | JWT | Delete a saved scan from history |

---

## 3. Scheduled Website & API Monitors (`/api/monitoring`, `/api/api-targets`)

| Method | URL | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/monitoring` | JWT | List your scheduled URL & API monitors |
| `POST` | `/monitoring` | JWT | Create a monitor (supports pasting a provider API key directly) and run check #1 immediately |
| `GET` | `/monitoring/:id` | JWT | View monitor details, latest 25 checks, latency comparison, and incidents |
| `PUT` | `/monitoring/:id` | JWT | Update monitor URL, thresholds, or secret |
| `PATCH` | `/monitoring/:id/pause` | JWT | Pause or resume scheduled checks |
| `POST` | `/monitoring/:id/check` | JWT | Run a manual check right now |
| `POST` | `/monitoring/:id/cancel` | JWT | Stop an in-progress manual check |
| `GET` | `/monitoring/:id/checks` | JWT | View paginated historical check logs |
| `DELETE` | `/monitoring/:id` | JWT | Delete monitor and its check history |

---

## 4. Connected Apps, Events, Incidents & Reports

| Method | URL | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/applications` | JWT | Register an app and receive a one-time `dp_live_...` API key |
| `GET` | `/applications/health` | JWT | View computed health (`Healthy`, `Degraded`, `Critical`, `Insufficient Data`, `Paused`) |
| `POST` | `/events` | `x-api-key` | Receive real app telemetry events (`endpoint`, `method`, `statusCode`, `responseTime`, `message`) |
| `GET` | `/events` | JWT | List real events (from both `Event` and `MonitoringCheck`) with filters and pagination |
| `GET` | `/incidents` & `PATCH` `/incidents/:id` | JWT | List incidents, change status, assign developer, add notes, or resolve |
| `GET` | `/dashboard/overview` | JWT | Real MongoDB summary counts and trends for the Overview page |
| `GET` | `/reports` & `/reports/export` | JWT | Aggregated uptime/error report and CSV file download |
| `GET` | `/status-pages/public/:slug` | Public | Public status view exposing only non-sensitive service health & incident titles |
