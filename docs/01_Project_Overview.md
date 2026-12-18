# 01 — Project Overview

## DevPulse — Website, API Monitoring & Incident Management Platform

DevPulse is a full-stack **MERN** (MongoDB, Express.js, React.js, Node.js) monitoring and incident management platform designed to give developers and operators real, evidence-backed visibility into:

1. **Public Website Availability, TLS & Page Health (`Website Checker`)**
   - Multi-sample HTTP/HTTPS timings (DNS lookup, TCP connect, TLS handshake, TTFB, total response time).
   - Live TLS certificate inspection (issuer, subject, SANs, protocol version, expiry countdown, hostname match, trust chain).
   - Security header audit against raw response headers (`Strict-Transport-Security`, `X-Content-Type-Options`, `Content-Security-Policy`, `Clickjacking` via `X-Frame-Options` or `frame-ancestors`, `Referrer-Policy`, `Permissions-Policy`, `COOP`, `COEP`, `CORP`).
   - HTML SEO & accessibility checks (`DOCTYPE`, `lang`, `title`, `meta description`, `viewport`, `canonical`, image `alt` attribute, mixed `http://` resources, same-origin link crawling).
   - NVIDIA NIM PII (`fastino/gliner2-pii`) & verification summary (`nvidia/nemotron-3.5-decision-8b`, `nvidia/nemotron-3.5-bolt-e4b`) when configured, plus PDF, JSON, and Markdown export.

2. **Scheduled Website & API Monitoring (`Apps & APIs`, `/monitoring`, `/api-monitoring`)**
   - Supports **Direct API Key Onboarding**: pasting an API key (`xai-...`, `nvapi-...`, `sk-...`, `gsk_...`, `AIza...`, `ghp_...`, `sk-or-...`, `hf_...`, `sk_live_...`) automatically resolves the verified provider endpoint and auth scheme, or lets users configure custom REST URLs, methods, headers, body, and JSON field assertions.
   - Encrypts endpoint secrets at rest with **AES-256-GCM** (`server/utils/cryptoVault.js`) and never exposes secrets in API responses.
   - Automatically triggers the first live check upon creation, continues on a `node-cron` schedule (`server/utils/schedulerJob.js`), tracks latency anomalies statistically (only when `>= 5` historical checks exist), opens incidents upon threshold violations, and automatically resolves incidents on recovery.

3. **Connected Application Telemetry (`POST /api/events`, `/events`, `/traces`)**
   - Developers register backend services, receive a one-time SHA-256 hashed `x-api-key` (`dp_live_...`), ingest real HTTP/error events, inspect correlated distributed request traces (`traceId`), and trigger error-rate incidents.

4. **Strict Real-Data Policy**
   - Zero dummy records, zero fake counts, zero fabricated charts. New accounts start clean with `0` counts and `Insufficient Data` health states until real checks or telemetry arrive.

