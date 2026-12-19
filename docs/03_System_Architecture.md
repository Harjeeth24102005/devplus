# 03 — System Architecture

DevPulse is organized as a modular MERN application with a clear separation between the React frontend in the client directory, the Express.js backend in the server directory, and the MongoDB database.

## Frontend Layer

The frontend is a React 19 application bundled with Vite and styled with Tailwind CSS. It runs on port 5173 during development and presents a clean, high-contrast interface designed for readability. Axios handles all communication with the backend REST API and automatically attaches the signed-in user's JWT token to protected requests. Recharts renders dashboard and report graphs directly from backend API data, while Socket.IO Client keeps a live WebSocket connection open so new events, check results, and incidents appear on screen immediately without refreshing the browser.

## Backend Layer

The backend runs on Node.js and Express 5 on port 5000, starting from `server/server.js` and `server/app.js`. Incoming HTTP requests pass through security middleware including Helmet, CORS, JSON body parsing, and rate limiters before reaching route handlers in `server/routes/` and business logic in `server/controllers/`. Request inputs are validated with Zod schemas so malformed requests are rejected cleanly with helpful messages.

Core monitoring and scanning engines live in `server/utils/`. When a user runs a website scan, `scanJobManager.js` queues the job and `websiteScannerService.js` executes pinned-IP HTTP and HTTPS requests, collects timing metrics, inspects the TLS socket certificate, checks raw security headers, parses HTML with Cheerio, and verifies internal links. The completed report is checked by `validateReport.js` before it is saved to MongoDB, and `pdfReportService.js` generates downloadable PDF files on request.

For scheduled monitoring, `unifiedMonitorService.js` handles both URL and API checks. When a monitor is created, `apiProviderResolver.js` matches recognized API key prefixes using `server/config/apiProviders.json`, and `cryptoVault.js` encrypts sensitive tokens with AES-256-GCM. A background scheduler in `schedulerJob.js` uses `node-cron` to check due monitors every minute. Whenever a check fails, `unifiedMonitorService.js` records the failure, evaluates alert rules through `alertService.js`, creates an incident if needed, and pushes live updates through `socketHandler.js`.

## Database Layer

The backend connects to MongoDB using Mongoose in `server/config/db.js`. All fourteen data schemas are defined in `server/models/` with proper validation, relationships, and indexes so queries for dashboard summaries, event logs, and incident histories remain fast and scoped strictly to each authenticated user.
