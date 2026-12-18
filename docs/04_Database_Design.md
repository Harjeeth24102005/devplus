# 04 — Database Design

All schemas are implemented in `server/models/` using Mongoose 9 with explicit user-ownership scoping and indexes.

## Core Collections

| Model (`server/models/`) | Purpose | Key Indexed Fields |
| --- | --- | --- |
| `User` | Developer accounts, password hash, preferences, onboarding tutorial flags (`tutorialCompleted`, `tutorialSkipped`, `tutorialLastViewed`), SHA-256 hashed password reset tokens | `email` (unique) |
| `MonitoringTarget` | Scheduled URL or API monitors, encrypted `encryptedAuthSecret` (`select: false`), masked secret preview, thresholds (`consecutiveFailureThreshold`, `latencyThresholdMs`), schedule interval, current computed health | `(userId, type, createdAt)`, `(isPaused, nextCheckAt)`, `healthStatus` |
| `MonitoringCheck` | Individual URL/API check executions, HTTP status, timing, sanitized headers, response snippet/hash, SSL details, JSON validation & statistical anomaly fields | `(targetId, createdAt)`, `(userId, createdAt)` |
| `WebsiteScan` | On-demand Website Checker async job state, raw check evidence array, summary verdict counts, TLS metadata, redirect chain, checked/skipped links, `validation` self-check results, `scannerVersion` | `(userId, url, startedAt)`, `(userId, createdAt)` |
| `Application` | Connected backend services using `dp_live_...` keys (stored strictly as SHA-256 `apiKeyHash` with `apiKeyPrefix` / masked preview), window & error-rate threshold | `(owner, name)`, `apiKeyHash` (unique) |
| `Event` | Real application telemetry sent to `POST /api/events` (`eventType`, `endpoint`, `method`, `statusCode`, `responseTime`, `traceId`, `message`) | `(application, timestamp)`, `eventType` |
| `Trace` | Aggregated distributed request spans grouped by `traceId` per application | `(application, traceId)` (unique) |
| `Incident` | Real incidents created from error-rate breaches, consecutive monitor failures, or manual triage, de-duplicated via `fingerprint` (`Open`, `Investigating`, `In Progress`, `Resolved`), `autoDetected`, `autoRecovered` | `(application, status)`, `(monitoringTarget, status)`, `fingerprint` |
| `IncidentActivity` | Immutable audit history of incident creation, status updates, assignment changes, notes, and automatic recovery | `(incident, createdAt)` |
| `AlertRule` & `Notification` | Custom user threshold rules (`consecutive_failures`, `latency_above`, `ssl_expiring`, `error_rate_above`) and alert delivery log | `(userId, targetId)`, `(userId, read, createdAt)` |
| `StatusPage`, `ServiceDependency`, `MaintenanceWindow` | Public service status pages (`/status/:slug`), upstream/downstream service impact links, and scheduled alert-suppression windows | `slug` (unique), `(userId, startTime, endTime)` |

