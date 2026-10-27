# RestNest public website

Use `npm run dev` for local development, `npm run build` for production compilation, and `npm run lint` for the existing ESLint rules. The lint command runs ESLint directly because Next.js 16 removed `next lint`.

## Local checkout simulation

The on-site checkout is staging-only and disabled by default. Set `CHECKOUT_MODE=staging`, `CHECKOUT_STAGING_WRITE_ENABLED=true`, `GUEST_PORTAL_STAGING_BOOKINGS=true`, `HOSTAWAY_RESERVATION_WRITES_ENABLED=false`, and an exact `CHECKOUT_ORIGIN`. Production accepts an HTTPS staging hostname but rejects the live RestNest hostnames. Local development may use a loopback HTTP origin. Hostaway credentials can remain configured for read-only synchronization; reservation creation is rejected unless its separate write switch is explicitly enabled.

```powershell
node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3010
```

Open `/booking/checkout`. This explicitly fictional preview creates no Hostaway reservation or charge and collects no card details. Production/test/live payment activation is not implemented. See [integration evidence and remaining prerequisites](../docs/hostaway-checkout-contract.md) before any external integration work.

Loopback network binding is mandatory: do not expose the preview through `0.0.0.0`, a public proxy or port forwarding. Host/Origin checks do not authenticate arbitrary remote HTTP clients. Web Locks serializes initial session creation across browser tabs; browsers without Web Locks support single-tab initialization only. Quotes expire for new submissions after 15 minutes, while submitted attempts/results have a 24-hour recovery window.

Run `npm run test:checkout` to check local state, validation, ownership and concurrent idempotency. Existing Guest Portal tests can be included with `node --test src/lib/guest-portal/*.test.mjs src/lib/checkout/*.test.mjs`.
