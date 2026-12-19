# 04 — Database Design

DevPulse stores all application data in MongoDB using Mongoose models located inside the `server/models/` directory. Every model enforces field validation, includes timestamps, and links records to the authenticated user who owns them so users can access only their own data.

## Overview of the Database Collections

User accounts and preferences are stored in `User.js`. This collection holds each user's name, email address, bcrypt-hashed password, alert preferences, hashed password-reset token, and tutorial flags (`tutorialCompleted`, `tutorialSkipped`, and `tutorialLastViewed`) so onboarding state persists across sessions.

On-demand website check results are stored in `WebsiteScan.js`. Each document saves the target URL, overall verdict, HTTP status code, response timings, TLS certificate details, individual check evidence items, checked and skipped internal links, and self-validation status. This makes it possible to browse scan history, compare earlier scans, and export saved reports later.

Scheduled website and API monitors are stored in `MonitoringTarget.js`, while each individual execution result is saved in `MonitoringCheck.js`. A `MonitoringTarget` stores the target URL, HTTP method, encrypted authentication credentials (`encryptedAuthSecret`, hidden from normal queries), a masked credential preview for safe display, latency and failure thresholds, schedule interval, and the current computed health state. Each time the target runs, a `MonitoringCheck` record logs the actual HTTP status code, response time, SSL state, JSON validation outcome, any real error returned by the endpoint, and the exact timestamp.

External backend applications that push telemetry events into DevPulse are stored in `Application.js`, alongside their incoming request logs in `Event.js` and correlated request timelines in `Trace.js`. An `Application` never stores a raw `dp_live_` API key; instead, it saves only a SHA-256 hash (`apiKeyHash`) and a short visible prefix. Incoming events submitted to `POST /api/events` are stored in `Event.js`, and events sharing a `traceId` are grouped together in `Trace.js` so developers can inspect request sequences.

Detected problems and their audit history are stored in `Incident.js` and `IncidentActivity.js`. When a scheduled monitor fails or an application's error rate crosses its threshold, DevPulse creates an `Incident` with a unique `fingerprint` so duplicate open incidents are avoided for the same active issue. Every change to that incident—including creation, status updates, developer assignment, investigation notes, and automatic recovery—is recorded chronologically in `IncidentActivity.js`.

Finally, operational features are supported by `AlertRule.js`, `Notification.js`, `StatusPage.js`, `ServiceDependency.js`, and `MaintenanceWindow.js`. These collections store custom user alert rules, delivered in-app and email notifications, shareable public status page configurations, service dependency links, and scheduled maintenance windows that temporarily suppress alert noise during planned work.

## How MongoDB Is Connected

Database connectivity is handled in `server/config/db.js`, which connects Mongoose to the connection string provided in the `MONGODB_URI` environment variable inside `server/.env`. During local development without a standalone MongoDB server installed on Windows, the project runs against a local MongoDB 6.0.16 instance managed by `mongodb-memory-server` at `mongodb://127.0.0.1:27017/devpulse`. For permanent cloud storage or production deployment, updating `MONGODB_URI` to a MongoDB Atlas connection string works immediately without changing any application code.
