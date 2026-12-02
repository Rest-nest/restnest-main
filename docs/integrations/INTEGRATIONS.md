# RestNest Integrations Specification

## 1. Integration inventory

Verify actual use and ownership of:
- Hostaway.
- Guest OTP/authentication.
- Google Maps.
- Twilio.
- Mailgun and/or Resend.
- Supabase services.
- Object storage.
- Meta Pixel.
- Google Analytics 4.
- Google Search Console.
- Cloudflare services.

Do not assume all are active or configured; inspect source and environment variable names, not secret values.

## 2. Hostaway

- Preserve existing integration semantics.
- Identify which system owns property, availability, pricing, booking and reservation state.
- Use authoritative API responses.
- Handle rate limits, timeouts and provider errors.
- Use idempotency for create/update operations where supported.
- Reconcile external and internal booking IDs.
- Do not infer confirmed booking from a local form submission.
- Test with provider sandbox or safe staging credentials.

## 3. Guest OTP

Audit baseline suggests:
- Six-digit OTP.
- HMAC-SHA256.
- Ten-minute expiry.
- Twelve-hour session.
- Rate limiting.

Verify these details in source before preserving or changing. Store OTP secrets securely, prevent replay, rate-limit issuance and verification, and avoid logging codes.

## 4. Google Maps

- Restrict API keys by domain/API.
- Keep server-side keys server-side.
- Avoid exposing unnecessary location/guest data.
- Handle quota and API errors.
- Use verified property coordinates and addresses.

## 5. Twilio and email providers

- Separate staging and production credentials.
- Avoid sending real messages from staging.
- Use templates and validated destinations.
- Log delivery status without logging message secrets or unnecessary personal data.
- Implement retry and suppression behavior.
- Verify provider webhooks.

## 6. GA4

See `docs/analytics/ANALYTICS_TECHNICAL_SPEC.md`. Configure Measurement ID and authorized Data API access. Respect consent and avoid PII.

## 7. Google Search Console

Use OAuth/service authorization appropriate to the property. Sync query/page/device/country metrics within API limits. Record data freshness and limitations.

## 8. Meta Pixel

Use browser events and optional Conversions API where configured and lawful. Deduplicate using event IDs. Respect consent and provider policy.

## 9. Integration reliability

Each integration must have:
- Centralized adapter.
- Typed request/response model.
- Timeout.
- Bounded retry policy.
- Error classification.
- Observability.
- Credential rotation instructions.
- Staging test.
- Documentation of source-of-truth responsibilities.
