# 01 — Project Overview

## What Is DevPulse?

**DevPulse** is a full-stack **MERN** (**MongoDB, Express.js, React, Node.js**) web application built to help developers monitor their websites and APIs and track technical incidents in one simple place.

Instead of guessing whether a website is down, slow, or missing basic security settings, DevPulse runs real checks on live URLs and API endpoints and shows the exact results from MongoDB.

---

## What You Can Do With DevPulse

### 1. Check Any Public Website (`Website Checker`)
- Enter any public website URL (for example, `https://www.example.com`).
- DevPulse makes real HTTP/HTTPS requests from the backend and checks:
  - **Availability & Status Code:** Whether the site responds (e.g., `200 OK`, `404 Not Found`, or unreachable).
  - **Speed (Response Time):** Measured across 3 real requests (DNS lookup, TCP connect, TLS handshake, time to first byte, and total time).
  - **SSL/TLS Certificate:** Issuer, validity, expiration countdown, and hostname match.
  - **Security Headers:** Checks real response headers (`Strict-Transport-Security`, `X-Content-Type-Options`, `Content-Security-Policy`, clickjacking protection, etc.) and gives copy-paste fixes for Nginx, Apache, Express, Netlify, Vercel, and Cloudflare.
  - **HTML & Internal Links:** Checks page `<title>`, meta description, mobile viewport, image `alt` tags, insecure `http://` links on HTTPS pages, and up to 25 internal links on the same site.
  - **Reports:** Save scan history, compare two scans side by side, and export reports as **PDF**, **JSON**, or **Markdown**.

### 2. Monitor APIs & Websites Automatically (`Apps & APIs`)
- Paste an API key directly (for supported services like `xai-...` for xAI Grok, `nvapi-...` for NVIDIA, `sk-...` for OpenAI/Anthropic, `gsk_...` for Groq, `AIza...` for Gemini, `ghp_...` for GitHub, `sk-or-...` for OpenRouter, `hf_...` for Hugging Face, `sk_live_...` for Stripe) or enter any custom REST API or public URL.
- DevPulse encrypts your API key securely using **AES-256-GCM**, immediately runs a real test request, and repeats checks on your chosen schedule (for example, every 5 minutes).
- If an API fails (for example, HTTP `401`, `403`, `404`, `500`, invalid JSON, or timeout), DevPulse records the real response in **Event Logs** and automatically opens an incident in **Incidents**—and automatically marks it resolved when the API returns `200 OK` again.

### 3. Collect Backend Events & Track Incidents (`Event Logs` & `Incidents`)
- External backend apps can register for a unique `x-api-key` (`dp_live_...`) and send real request logs (`POST /api/events`).
- Developers can view all logs, track incidents (`Open` → `Investigating` → `In Progress` → `Resolved`), add notes, assign owners, and review full incident history.

---

## 100% Real-Data Promise

- **No fake numbers or demo data:** New accounts start at `0` with clear empty states.
- **Honest health indicators:** When no checks have run yet, DevPulse shows `Insufficient Data`—never a fake green "Healthy" badge.
- **Honest scan limits:** If a check cannot finish (for example due to DNS failure or timeout), it is clearly marked `NOT_VERIFIED` rather than guessing `PASS` or `ISSUE`.
