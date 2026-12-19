# 03 — System Architecture

## How the Whole System Works (In Simple Terms)

DevPulse has three main parts that talk to each other:

1. **Frontend (`client/` — React + Vite on Port `5173`)**: The website you open in your browser. It sends requests to the backend using **Axios** and listens for real-time updates using **Socket.IO**.
2. **Backend (`server/` — Node.js + Express on Port `5000`)**: The server brain. It checks logins, runs real website/API checks, encrypts keys, decides when to open or close incidents, and exports PDF/CSV reports.
3. **Database (`MongoDB`)**: Stores users, website scans, scheduled monitors, check logs, application events, incidents, and notifications.

```text
Browser (React + Tailwind + Recharts + Socket.IO)
   │
   │  REST API requests (/api/...)  &  Live WebSocket updates
   ▼
Express Server (server/server.js + server/app.js)
   ├── Auth & Security      (JWT login, bcrypt passwords, rate limits, SSRF guard)
   ├── Website Checker      (HTTP/HTTPS timings, TLS certs, headers, HTML, PDF export)
   ├── Scheduled Monitors   (node-cron runs checks every minute, encrypts API keys)
   ├── Event & Trace Logger (Collects real events & groups traceId timelines)
   └── Incident Engine      (Opens incidents on failures, auto-resolves on recovery)
   │
   │  Mongoose ODM (server/config/db.js)
   ▼
MongoDB Database (Local MongoDB or MongoDB Atlas)
```

---

## Step-by-Step: What Happens Behind the Scenes

### Flow A: Scanning a Website (`Website Checker`)
1. You enter a URL in the browser and click **Scan Website**.
2. The backend validates the URL through `ssrfGuard.js` to make sure it is a safe public website (not a private or localhost address).
3. `scanJobManager.js` runs the scan in the background and streams live progress (`DNS` → `Connecting` → `Certificate` → `Headers` → `HTML` → `Crawl`) back to your screen.
4. `websiteScannerService.js` measures real response times, inspects the SSL certificate, checks headers and HTML, and runs `validateReport.js` to double-check consistency.
5. The final report is saved in MongoDB (`WebsiteScan`) so you can revisit it, compare with older scans, or download it as PDF/JSON/Markdown.

### Flow B: Monitoring an API Key or URL (`Apps & APIs`)
1. You paste an API key or endpoint URL and click **Create Monitor**.
2. If you pasted a recognized key prefix (such as `xai-...` or `nvapi-...`), `apiProviderResolver.js` fills in the matching provider endpoint automatically.
3. `cryptoVault.js` encrypts the key before saving it in MongoDB (`MonitoringTarget`).
4. DevPulse immediately runs the first real check (`unifiedMonitorService.js`) and then repeats it on schedule via `schedulerJob.js` (`node-cron`).
5. Every check saves a real log (`MonitoringCheck`, visible on **Event Logs**). If the check fails (e.g., `401`, `403`, `404`, `500`, invalid JSON, or timeout) and hits the failure threshold, DevPulse opens an **Incident** and notifies your screen live over **Socket.IO**.
