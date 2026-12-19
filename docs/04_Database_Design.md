# 04 — Database Design

DevPulse uses **MongoDB** with **Mongoose** schemas stored in `server/models/`. Every record is linked to its owner (`userId` or `owner`) so users can only access their own real data.

---

## Main Collections (Tables) Explained Simply

| Model File (`server/models/`) | What It Stores | Why It Matters |
| --- | --- | --- |
| **`User.js`** | Name, email, hashed password (`bcryptjs`), user preferences, password reset token hash, and onboarding tutorial status (`tutorialCompleted`, `tutorialSkipped`). | Handles login and remembers whether a user finished or skipped the first-time tutorial. |
| **`WebsiteScan.js`** | Saved Website Checker reports: target URL, status (`Looks healthy` / `Needs attention` / `Partially verified`), HTTP status, timings, SSL info, all individual checks, crawled links, and validation status. | Powers scan history, scan comparison, and PDF/JSON/Markdown downloads. |
| **`MonitoringTarget.js`** | Scheduled website or API monitors: name, URL, HTTP method, AES-256-GCM encrypted API key (`select: false`), masked preview (`••••dUcU`), failure threshold, schedule interval, and current health (`Healthy`, `Degraded`, `Critical`, `Insufficient Data`, `Paused`). | Stores what endpoints DevPulse monitors automatically in the background. |
| **`MonitoringCheck.js`** | Each individual check run for a `MonitoringTarget`: HTTP status code, response time (ms), SSL status, JSON validation result, real error message, and timestamp. | Feeds **Event Logs**, latency history, anomaly math, and incident triggers. |
| **`Application.js`** | Registered external backend applications, environment (`Development`/`Staging`/`Production`), error threshold, and SHA-256 hashed `dp_live_...` API key. | Lets external servers push telemetry events safely into DevPulse. |
| **`Event.js`** | Individual telemetry events sent to `POST /api/events` (endpoint, HTTP method, status code, response time, error message, optional `traceId`). | Powers **Event Logs** and automatic error-rate incident detection for backend apps. |
| **`Trace.js`** | Groups multiple `Event` records sharing the same `traceId` into a single request timeline. | Powers the **Request Traces** page. |
| **`Incident.js`** | Detected failures (`Open`, `Investigating`, `In Progress`, `Resolved`), severity (`Low`, `Medium`, `High`, `Critical`), trigger reason, `fingerprint` (prevents duplicates), and `autoRecovered` flag. | Tracks problems from detection to resolution. |
| **`IncidentActivity.js`** | Step-by-step history log on every incident (creation, status change, assignment, notes, automatic recovery). | Gives developers a clear audit trail for debugging. |
| **`AlertRule.js` & `Notification.js`** | Custom user alert conditions (latency, consecutive failures, SSL expiry, error rate) and delivered alert messages. | Powers the notification bell and **Alerts** page. |
| **`StatusPage.js`, `ServiceDependency.js`, `MaintenanceWindow.js`** | Public status page configs (`/status/:slug`), service dependency links, and scheduled maintenance windows that suppress planned alerts. | Supports team operations without mixing secrets into public views. |

---

## How MongoDB Runs in This Project

- **Connection file:** `server/config/db.js` connects using `process.env.MONGODB_URI`.
- **Local Development:** Uses `mongodb://127.0.0.1:27017/devpulse` (currently backed locally by `mongodb-memory-server` 6.0.16 when no local MongoDB Windows service is installed).
- **Production / Persistent Storage:** Point `MONGODB_URI` in `server/.env` to **MongoDB Atlas** (`mongodb+srv://...`) or a persistent local MongoDB server.
