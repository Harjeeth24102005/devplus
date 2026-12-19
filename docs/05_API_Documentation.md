# 05 — API Documentation

The DevPulse backend exposes a REST API at `http://localhost:5000/api`. All endpoints return consistent JSON responses containing a `success` boolean, an explanatory `message`, and a `data` payload when applicable. Protected routes require a valid JWT token in the `Authorization` header (`Bearer <token>`), while external telemetry submission uses an application key in the `x-api-key` header.

## Authentication and User Profile Endpoints

Public authentication routes under `/api/auth` allow users to register an account (`POST /api/auth/register`), sign in to obtain a JWT token (`POST /api/auth/login`), request a single-use password reset token (`POST /api/auth/forgot-password`), and reset their password (`POST /api/auth/reset-password`). Once authenticated, users can check their session with `GET /api/auth/me`, log out with `POST /api/auth/logout`, update profile and monitoring preferences with `PATCH /api/auth/profile`, change their password with `PATCH /api/auth/password`, and save onboarding tutorial state with `PATCH /api/auth/tutorial`. A public server health endpoint is also available at `GET /api/health` to confirm API and MongoDB connectivity.

## Website Checker Endpoints

Website scanning is handled under `/api/scans`. Sending a URL to `POST /api/scans` validates the address against SSRF rules, queues an asynchronous scan job, and returns a `scanId`. Clients can listen for live progress updates over Server-Sent Events at `GET /api/scans/:id/events` and fetch the completed report at `GET /api/scans/:id`. Users can also browse or search their past scans with `GET /api/scans`, download any report in PDF, JSON, or Markdown format via `GET /api/scans/:id/export`, or delete a scan from history with `DELETE /api/scans/:id`.

## Unified URL and API Monitoring Endpoints

Scheduled website and API endpoint monitors are managed through `/api/monitoring` (with `/api/api-targets` available as an alias for API targets). Users can list their monitors with `GET /api/monitoring` and create a new monitor with `POST /api/monitoring`. If an API key is provided directly for a recognized provider, the backend resolves the provider's verification URL automatically, encrypts the key at rest, and runs an initial live check right away. Individual target details and the latest 25 check runs can be fetched via `GET /api/monitoring/:id`, updated with `PUT /api/monitoring/:id`, paused or resumed with `PATCH /api/monitoring/:id/pause`, checked manually with `POST /api/monitoring/:id/check`, cancelled mid-run with `POST /api/monitoring/:id/cancel`, or deleted with `DELETE /api/monitoring/:id`. Paginated check history is served at `GET /api/monitoring/:id/checks`.

## Connected Applications, Events, Incidents, and Operations

Application telemetry is managed under `/api/applications`, `/api/events`, and `/api/traces`. Registered apps can be created (`POST /api/applications`), toggled (`PATCH /api/applications/:id/monitoring`), rotated (`POST /api/applications/:id/regenerate-key`), and inspected for health (`GET /api/applications/health`). External applications send real monitoring events to `POST /api/events` using their `x-api-key`, and logged-in users can query combined telemetry and scheduled check events at `GET /api/events` as well as grouped request traces at `GET /api/traces`.

Dashboard statistics come from `GET /api/dashboard/overview`, incident listing and updates are handled under `/api/incidents`, uptime reports and CSV downloads live at `/api/reports` and `/api/reports/export`, alert rules and notifications use `/api/alerts/*`, maintenance windows use `/api/maintenance`, dependency mapping uses `/api/dependencies`, and shareable status pages use `/api/status-pages` along with the public unauthenticated endpoint `GET /api/status-pages/public/:slug`.
