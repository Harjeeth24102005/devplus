# 08 — Known Limitations

Like any self-hosted monitoring platform, DevPulse has several practical limitations that users should keep in mind.

First, every website scan and scheduled API check runs from the single server where the DevPulse backend is hosted. Because content delivery networks, caching layers, and geographic routing can serve different responses based on region or `User-Agent`, response times and security headers observed by DevPulse represent a single-point public check rather than global multi-region monitoring.

Second, the public Website Checker can inspect only publicly reachable HTTP responses, TLS certificates, response headers, and HTML pages. It cannot inspect private backend application logs, internal database performance, or authenticated routes unless the developer connects their application using an API key and sends telemetry events to `POST /api/events`.

Third, HTML and SEO checks in the Website Checker inspect the initial raw HTML returned by the web server by default. Websites built as client-side Single Page Applications render much of their content in the browser with JavaScript, so full rendered DOM inspection requires enabling optional Playwright rendering (`ENABLE_RENDERED_CHECKS=true`) in an environment with Chromium installed.

Fourth, email notifications for incidents and password reset requests rely on Nodemailer and valid SMTP settings in `server/.env`. When SMTP credentials are not configured, DevPulse still records alert notifications inside the web dashboard and hashes reset tokens safely without exposing secrets in HTTP responses, though outbound emails are not delivered.

Fifth, monitoring external paid or quota-limited APIs (such as xAI Grok or NVIDIA NIM) depends on valid API keys and remaining account credits on those external services. When an upstream provider returns an HTTP 401 or 403 error due to expired keys or exhausted team credits, DevPulse truthfully reports that failure in Event Logs and opens an incident rather than masking the error.

Finally, when running locally without a persistent MongoDB Community installation, the project uses an embedded `mongodb-memory-server` instance for convenience. Data stored in that local memory instance lasts only while the database process stays running; for permanent storage in real usage or deployment, `MONGODB_URI` in `server/.env` should be pointed to MongoDB Atlas or a persistent MongoDB server.
