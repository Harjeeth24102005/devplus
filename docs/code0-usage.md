# Code0 Usage

I used the Code0 Visual Studio Code extension (`frigga.code0`) during the development of DevPulse for testing my website and making minor changes and fixes across the project.

## How Code0 Helped With Website Testing

Inside VS Code, I used Code0 while testing the DevPulse website features—especially the Website Checker, Apps and APIs monitoring, Event Logs, and Incidents workflows—to make sure all displayed numbers and reports reflected 100% real data from live checks and MongoDB. I also used it alongside running the automated backend and frontend Jest suites, the linter, and the production Vite build to confirm there were no broken routes, missing imports, or false scan warnings.

## Minor Project Changes Made

While testing and refining the project, I made several small, focused changes with Code0's assistance. I expanded direct API key auto-detection so keys such as `xai-` resolve cleanly to the right endpoint and improved the modal helper text when an unknown key prefix is pasted. I fixed API error handling in the monitoring service so real HTTP 4xx and 5xx failures (like HTTP 403 responses) update Event Logs with the actual error message and open real incidents automatically instead of staying empty. I also cleaned out unused starter template files, aligned the `client/`, `server/`, `docs/`, and `screenshots/` folder layout, and rewrote the documentation so the entire project is easy to understand.

## Observed Verification Results

All minor changes and fixes were verified directly after editing by running the project's test and build commands: `npm test --prefix server` passed 9 out of 9 suites (35 out of 35 tests), `npm test --prefix client` passed 4 out of 4 suites (22 out of 22 tests), `npm run lint --prefix client` completed with 0 errors, and `npm run build --prefix client` completed successfully.
