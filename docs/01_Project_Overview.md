# 01 — Project Overview

DevPulse is a full-stack web application built with the MERN stack, which consists of MongoDB, Express.js, React.js, and Node.js. It is designed to help software developers monitor public websites, check API endpoints, collect real application event logs, and manage technical incidents from a single place.

Many developers struggle to know immediately when a live website goes down, when an SSL certificate is close to expiring, or when an API starts returning errors. DevPulse solves this problem by running real checks against live URLs and APIs and storing every result in MongoDB so developers can review issues clearly and track them until they are resolved.

## Main Features of DevPulse

First, DevPulse includes an on-demand Website Checker. A user enters any public website address, and the backend server connects to that website using Node.js HTTP and HTTPS modules. It measures real connection and response times, inspects the TLS security certificate and expiration date, verifies security headers in the raw response, reads the HTML page to check basic SEO and accessibility elements, and checks internal links on the same domain. Once the scan finishes, the user can view every detail in plain language, compare the scan with earlier scans, or export the report as a PDF, JSON, or Markdown file.

Second, DevPulse provides scheduled Website and API monitoring under the Apps and APIs section. Users can paste an API key directly for supported providers such as xAI Grok, NVIDIA, OpenAI, Anthropic Claude, Google Gemini, Groq, GitHub, OpenRouter, Hugging Face, or Stripe, or they can configure any custom REST API or website URL. Any API key entered here is encrypted on the server before it is saved to the database. As soon as a monitor is created, DevPulse runs an immediate live check and continues running checks on the chosen schedule.

Third, DevPulse includes real Event Logs and automated Incident Management. External backend applications can register for an API key and send request events directly to the DevPulse backend. In addition, every scheduled URL or API check is recorded as an event. When a monitored API or website fails, such as returning an HTTP 401, 403, 404, or 500 error, failing JSON validation, or timing out, DevPulse automatically records the real error message and creates an incident. Once the endpoint recovers and passes its check again, DevPulse automatically marks the incident as resolved.

## Commitment to Real Data

DevPulse does not use sample records, fake counts, or random chart data. When a new user creates an account, every counter starts at zero and pages show clear empty states explaining how to start monitoring. If a check has not run yet, the system displays Insufficient Data instead of a misleading green status. Similarly, if a website scan cannot complete a check due to a network error or timeout, it marks that check as Not Verified rather than guessing the result.
