# 07 — Code0 Usage

I used the Code0 Visual Studio Code extension (`frigga.code0`) directly inside VS Code during development to assist with testing my website and making minor changes and fixes across the project.

## Website Testing With Code0

While verifying DevPulse, I used Code0 alongside local test runs to inspect how the Website Checker, Apps and APIs monitor, Event Logs, and Incidents pages behaved against real targets. Specifically, I checked that website scans reported genuine HTTP status codes, TLS certificate information, and raw response headers rather than placeholder values, and confirmed that backend and frontend automated test suites ran cleanly after updates.

## Minor Changes and Fixes Made With Code0

During development and review, I also used Code0 to help carry out several small, practical improvements across the codebase. On the Apps and APIs page and backend resolver, I added direct API key prefix detection for additional providers such as xAI Grok (`xai-`) and fixed a misleading empty endpoint placeholder so users know when a custom provider or URL is required. In the monitoring service, I updated API status evaluation so unexpected HTTP 4xx and 5xx responses, such as HTTP 403 permission or credit errors, are treated as critical failures that extract real upstream error messages and trigger genuine incidents automatically. Finally, I removed unused Vite template assets and starter files, updated `docs/` with clear project documentation, and organized the repository into clean `client/`, `server/`, `docs/`, and `screenshots/` directories.

## Independent Verification

Every change made while working with Code0 was verified independently by running the full project checks: the backend Jest suite passed all 9 suites and 35 tests, the frontend Jest suite passed all 4 suites and 22 tests, `oxlint` passed with 0 errors, and `vite build` built the production client bundle cleanly.
