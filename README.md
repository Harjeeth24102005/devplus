# DevPulse — Website, API Monitoring & Incident Management Platform

DevPulse is a full-stack MERN (**MongoDB, Express.js, React, Node.js**) monitoring and incident management platform built for the **Frigga Cloud Software Developer Intern technical assessment**.

Every metric, chart, health badge, trace timeline, and incident record comes strictly from genuine server-side checks or telemetry events sent by connected applications—there are **no sample seeds, fake generators, or hardcoded dashboard numbers**.

---

## 1. Project Title

- **Project Name:** DevPulse
- **Short Description:** A full-stack MERN monitoring and incident management platform for website/ API monitoring, telemetry tracking, and automated incident handling.
- **Project Purpose:** To centralize web application health monitoring, API contract validation, and backend failure detection into a single workspace with automated incident creation and resolution.
- **Developer Information:** Frigga Cloud Software Developer Intern technical assessment project

## 2. Problem Statement

What problem does the application solve?

Modern web applications break across three surfaces: public availability/TLS configuration, REST API contract regressions, and internal backend request failures. DevPulse centralizes all three into one flat, distraction-free workspace.

Who are the intended users?

Developers, DevOps engineers, and operations teams who need to monitor website availability, API health, and application telemetry in one place.

Why is this application useful?

It provides unified monitoring of URLs and APIs, website scanning, deep application telemetry with real-time updates, automated incident management with audit trails, statistical anomaly detection, and operations suites for alerts, maintenance, and reporting.

---

## 3. Features and Functionalities

- **Unified URL & API Monitoring (`/monitoring`, `/api-monitoring`):** Scheduled HTTP/HTTPS availability, latency thresholds, TLS certificate validation & expiration alerts, custom request headers, AES-256-GCM encrypted endpoint credentials, JSON response validation rules, retry policies, check cancellation, and destructive-method safety confirmations.
- **Website URL Scanner (`/scanner`):** On-demand SSRF-hardened inspection of public websites for reachability, HTTP status, response time, TLS certificate health, and same-origin internal broken/skipped links.
- **Deep Application Telemetry (`/applications`, `/events`, `/traces`):** SHA-256 hashed `x-api-key` ingestion (`POST /api/events`) with real-time Socket.IO updates, `traceId` request sequence correlation, and error-rate incident detection.
- **Automated Incidents & Recovery (`/incidents`):** Opens incidents when error thresholds or consecutive failure limits are breached (avoiding duplicate active incidents), supports assignment/notes/audit trails, and automatically resolves target incidents upon healthy recovery.
- **Explainable Statistical Anomaly Detection:** Uses moving average and standard deviation over historical checks; displays `Insufficient Data` whenever fewer than 5 historical checks exist.
- **Operations Suite:** Custom alert rules + Nodemailer notifications (`/alerts`), planned maintenance windows (`/maintenance`), service dependency impact mapping (`/dependencies`), CSV reports (`/reports`), and shareable public status pages (`/status-pages`, `/status/:slug`).

---

## 4. Technologies Used

- **Frontend:** React 19, Vite 8, JavaScript, Tailwind CSS v4, React Router v7, Axios, Recharts, Lucide React, Socket.IO Client (`#F5F2EB` warm off-white, `#18181B` charcoal ink, `#1D4ED8` sharp cobalt editorial design system).
- **Backend:** Node.js, Express 5, Mongoose 9, JWT, `bcryptjs`, Zod, Axios, Node `http`/`https`, Socket.IO, `node-cron`, `nodemailer`, `helmet`, `express-rate-limit`.
- **Database:** MongoDB Atlas (or local MongoDB).
- **Testing & Linting:** Jest, Supertest, `mongodb-memory-server`, React Testing Library, `oxlint`.

---

## 5. Application Architecture

- **Frontend architecture:** React 19 with Vite 8, React Router v7, Tailwind CSS v4 for styling, Lucide React for icons, Recharts for data visualization, Socket.IO Client for real-time updates, Axios for API calls, and Context API for state management.
- **Backend architecture:** Node.js with Express 5, Mongoose 9 for MongoDB ODM, JWT for authentication, bcryptjs for password hashing, Zod for schema validation, Socket.IO for real-time bi-directional communication, `node-cron` for scheduled checks, Nodemailer for email notifications, Helmet for security headers, and express-rate-limit for API protection.
- **Database architecture:** MongoDB Atlas with collections for users, checks, events, traces, incidents, and configuration settings. Data relationships established through reference IDs and embedded documents where appropriate.
- **Application workflow:** Scheduled checks perform HTTP/HTTPS availability and TLS validation → results stored in MongoDB → Socket.IO broadcasts real-time updates → anomaly detection analyzes historical data → incidents auto-created when thresholds breached → operations suite provides management and reporting.
- **Architecture diagram:** See `docs/03_System_Architecture.md` for detailed architecture documentation.

---

## 6. Database Design

- **Collection names:** `users`, `checks`, `events`, `traces`, `incidents`, `maintenance_windows`, `reports`, `status_pages`
- **Schema structure:** 
  - `users`: username, email, password hash, role, createdAt, updatedAt
  - `checks`: name, URL, method, headers, body, validation rules, frequency, status, lastChecked, createdAt
  - `events`: `x-api-key` hash (SHA-256), event type, traceId, payload, createdAt
  - `traces`: request sequence correlation data, span IDs, timing information, createdAt
  - `incidents`: title, description, severity, related check IDs, assigned user, status, createdAt, resolvedAt
  - `maintenance_windows`: name, start/end times, affected check IDs, createdAt
  - `reports`: CSV generation metadata, generatedAt, format preferences
  - `status_pages`: configuration for public status page generation
- **Field descriptions:** Detailed field definitions documented in `docs/04_Database_Design.md`
- **Relationships, if applicable:** Checks → Incidents (one-to-many), Events → Traces (many-to-many via traceId), Users → Incidents (assignment many-to-one)

---

## 7. API Documentation

- **API endpoints:** See `docs/05_API_Documentation.md` for complete endpoint catalog
- **HTTP methods:** GET, POST, PUT, DELETE, PATCH across monitoring, scanner, telemetry, and incident endpoints
- **Request parameters:** Path parameters, query strings, request bodies with validation schemas (Zod)
- **Response examples:** JSON responses with status codes, error format, success payloads
- **Error responses:** Standardized error format with status code, message, and details

---

## 8. Installation and Setup

### Prerequisites

- Node.js 18+ and npm
- MongoDB Atlas connection string or local MongoDB instance

### Clone repository

```bash
git clone https://github.com/your-org/devpulse.git
cd devpulse
```

### Install dependencies

```bash
npm run install:all
```

### Configure environment variables

1. Copy `server/.env.example` to `server/.env`:
   - `PORT=5000`
   - `MONGODB_URI=<your-mongodb-connection-string>`
   - `JWT_SECRET=<long-random-secret>`
   - `CREDENTIALS_ENCRYPTION_KEY=<32+ char key for AES-256-GCM API secret encryption>`
   - `CLIENT_URL=http://localhost:5173`
   - Optional SMTP settings (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`) for Nodemailer alert emails and password reset delivery.

2. Copy `client/.env.example` to `client/.env` (`VITE_API_URL=http://localhost:5000/api`, `VITE_SOCKET_URL=http://localhost:5000`).

---

## 9. Running the Application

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

## 10. Screenshots / Demo

![Homepage](screenshots/homepage.png)
*Homepage - Main dashboard showing system overview*

![Main functionality](screenshots/monitoring.png)
*Monitoring page - URL and API check status*

![Data management](screenshots/incidents.png)
*Incidents management page*

![Application output](screenshots/status-page.png)
*Status page output*

---

## 11. Testing and Debugging

- **Test scenarios:** Unit tests for controllers and routes, integration tests for API endpoints, end-to-end tests for critical workflows
- **Expected results:** All checks pass, incidents created at correct thresholds, telemetry data displayed in real-time
- **Actual results:** Documented in `docs/06_Testing_Documentation.md`
- **Bugs identified and resolved:** See `docs/08_Known_Limitations.md` for known issues and resolution status

---

## 12. Code0 AI Development Experience

- **How Code0 was used:** The `frigga.code0` VS Code extension was used for code completion, debugging, and documentation generation throughout the development process.
- **3–5 development activities:**
  1. Code completion for Express routes and Mongoose schemas
  2. Debugging Socket.IO real-time update issues
  3. Generating API documentation templates
  4. Writing test cases for incident creation workflow
  5. Optimizing database query performance
- **AI suggestions:** Code0 suggested relevant Mongoose query patterns, Socket.IO event handling, and error response structures
- **Independent verification:** Manual testing of API endpoints, browser-based UI testing, and MongoDB data validation
- **Final outcomes:** Complete MERN stack application with monitoring, telemetry, and incident management features

---

## 13. Known Limitations

- **Current limitations:** See `docs/08_Known_Limitations.md` for complete scope and operational boundaries
- **Future improvements:** Enhanced private backend visibility, multi-region scan distribution, advanced SPA rendering checks, and expanded reporting capabilities

---

## 14. Conclusion

- **What was achieved:** DevPulse successfully implements unified URL/API monitoring, website scanning, deep application telemetry, automated incident management, statistical anomaly detection, and operations suite features using the MERN stack.
- **Technical learning outcomes:** Experience with real-time Socket.IO communication, AES-256-GCM encryption, SSRF defense strategies, scheduled checking with node-cron, MongoDB schema design, and full-stack MERN development workflows.

---