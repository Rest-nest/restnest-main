# Security and Privacy Requirements

**Status:** Requirements specification. Verification against the staging deployment is recorded in [`SECURITY_REVIEW_2026-12.md`](SECURITY_REVIEW_2026-12.md) (2026-12-03), which maps every item in §7 to a verdict with file:line evidence.

## 1. Principles

- Secure by default, least privilege and server-side enforcement.
- Preserve existing business behavior while fixing security defects.
- No secrets, tokens, private keys, production data or `.env` files in source control, browser bundles, logs or analytics events.
- Do not claim a control is implemented without code, configuration or test evidence.

## 2. Authentication and authorization

The audit baseline mentions `super_admin` and `admin`; verify actual role names, claims and boundaries before implementing checks.

- Enforce authorization server-side on every privileged route, mutation and background job. Hiding UI elements is not authorization.
- Centralize role/permission checks; avoid scattered ad-hoc conditionals.
- Require explicit permission for analytics integration configuration, AI article approval and publication, user administration, accounting and destructive actions.
- Preserve the existing guest OTP flow until verified replacement is approved. Confirm expiry, retry limits, session lifetime and rate limiting.
- Use secure, HttpOnly, SameSite cookies with environment-specific domains; enforce HTTPS everywhere.
- Log sensitive administrative actions with actor, timestamp, action and target, without logging secrets or unnecessary personal data.

## 3. Secrets and configuration

- Keep privileged credentials server-side only.
- Use separate development, staging and production secrets; document variable names, never values.
- Rotate any credential exposed in history, logs or chat.
- Add secret scanning to CI and verify no private key or `.env` is tracked.
- Keep third-party API keys (Hostaway, Twilio, Mailgun/Resend, maps, AI provider, analytics) out of client bundles.

## 4. Input, abuse and transport controls

- Validate and sanitize all untrusted input; encode output in the appropriate context.
- Apply rate limiting to authentication, OTP, inquiry/booking submission and public API endpoints.
- Protect state-changing requests with CSRF defenses where cookie-based authentication is used.
- Restrict CORS origins and webhook origins to explicit environment-specific allowlists.
- Keep dependencies patched; review known vulnerabilities for the actual dependency tree.
- Avoid duplicate booking submissions with idempotency keys or equivalent server-side guards.

## 5. Guest and owner data

- Minimize collection and retention; define retention periods per data class.
- Protect guest, owner, booking and accounting records with encryption in transit and at rest via the chosen provider.
- Restrict access by role and purpose; audit reads and exports of sensitive data.
- Never expose drafts, internal notes, admin-only records or unpublished content through public APIs or rendering.
- Staging must not contain real guest communications, payment data or production personal data.

## 6. Analytics and AI controls

- Analytics must be consent-aware and continue to function via first-party collection when third parties are unavailable.
- Do not send direct personal identifiers (email, phone, guest name, booking ID linked to a person) to analytics providers.
- AI-generated articles require explicit human approval; no job or model may approve or publish directly.
- Preserve research references, revisions, reviewer identity and publication history.
- Never fabricate properties, businesses, addresses, hours, prices, amenities or availability; respect image licensing and attribution.

## 7. Verification checklist

- [ ] Role and permission inventory confirmed against source code.
- [ ] Authorization tests for every privileged route and job.
- [ ] OTP expiry, retry and rate-limit behavior tested.
- [ ] Secrets scan clean; no `.env` or key tracked.
- [ ] Secure cookie and CORS configuration verified per environment.
- [ ] Public API tested for draft/admin-data leakage.
- [ ] Analytics payload reviewed for personal identifiers.
- [ ] Backup/restore and incident/rollback runbook verified.
- [ ] Findings and residual risks recorded in `KNOWN_ISSUES.md`.
