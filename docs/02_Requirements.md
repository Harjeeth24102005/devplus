# 02 — Project Requirements

This document describes the core functional, accuracy, and security requirements of DevPulse in straightforward terms.

## Core Functional Requirements

Users must be able to register an account, sign in securely, update their profile and password, and recover a forgotten password through a secure reset flow. When a new user signs in for the first time, DevPulse offers an interactive walkthrough tutorial that explains each section of the interface, and remembers whether the user finished or skipped it across future logins.

In the Website Checker module, users must be able to submit any public HTTP or HTTPS URL and receive an accurate report backed by real server measurements. The scanner must check website reachability, HTTP status codes, redirect chains, multi-sample response times, SSL certificate trust and expiration dates, security headers, HTML metadata, and same-origin internal links. Users must also be able to view scan history, delete old scans, compare two scans, and download reports as PDF, JSON, or Markdown files.

In the Application and API Monitoring module, users must be able to add both scheduled website checks and API endpoint checks. For convenience and accuracy, users can paste a supported API key directly to auto-fill the provider endpoint and authentication setup, or configure a custom URL, HTTP method, headers, body, and JSON validation rules. Destructive HTTP methods such as POST, PUT, PATCH, and DELETE require explicit confirmation before a manual check runs.

In the Event Logs and Incident Management modules, every event from external connected applications and every scheduled monitoring check must appear with search, filtering, and pagination. When error thresholds or consecutive failure rules are breached, DevPulse must automatically open an incident without creating duplicate open incidents for the same ongoing problem. Users can assign incidents, change their status, add investigation notes, view a full activity history, and let scheduled monitors automatically resolve incidents when service health returns to normal.

## Data Accuracy and Security Requirements

Every statistic, chart, and report in DevPulse must come strictly from real checks and real MongoDB records, with zero placeholder or fabricated data. Before any website scan report is saved or displayed, a backend validation module verifies that summary counts match the individual checks and that failed or skipped checks are never labeled as passing.

To keep user data and external networks safe, passwords are always hashed with bcryptjs before saving, monitoring API keys are encrypted at rest using AES-256-GCM, and application telemetry keys are stored only as one-way SHA-256 hashes. All outbound website scans and API checks pass through an SSRF protection guard that resolves DNS in advance and blocks localhost, private IP networks, link-local addresses, and cloud metadata endpoints. Every API route verifies user ownership so users can access only their own records.
