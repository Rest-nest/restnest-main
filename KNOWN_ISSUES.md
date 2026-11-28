# Known Issues and Open Questions

This document records items that require repository or provider verification. It must be updated during the audit.

## Repository and application
- Confirm private source repository access and current branch state.
- Confirm destination repository contents and history.
- Verify actual public app topology and feature overlap.
- Verify admin module inventory and existing build/test commands.

## Database
- Confirm actual provider and schema.
- Verify approximate migration count.
- Inventory RLS, triggers, functions, extensions, storage and auth dependencies.
- Decide between PostgreSQL continuation, PostgreSQL + Hyperdrive, D1 or hybrid only after ADR.

## Integrations
- Verify Hostaway responsibilities and credentials availability.
- Verify OTP details, expiry, session behavior and rate limits.
- Verify Maps, Twilio, Mailgun/Resend and Meta configuration.
- Verify storage bucket spelling and object references.
- Confirm GA4 and Search Console property access.

## Analytics
- Define metric semantics with business stakeholders.
- Confirm consent requirements and retention.
- Define revenue and occupancy formulas against accounting and booking data.
- Confirm attribution model and any available ad spend sources.

## AI content
- Select AI provider/model and approved research sources.
- Define brand voice and editorial templates from existing content.
- Define target languages and word-count defaults.
- Define image sourcing/generation provider and licensing rules.
- Configure reviewer roles and notification channels.

## Production release
- Production DNS/cutover and deployment remain approval-gated.
- Existing `restnest.ca` production must remain untouched until explicit approval.
