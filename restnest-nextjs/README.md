# RestNest public website

Use `npm run dev` for local development, `npm run build` for production compilation, and `npm run lint` for the existing ESLint rules. The lint command runs ESLint directly because Next.js 16 removed `next lint`.

## Local checkout simulation

The on-site checkout preview is disabled by default. In ignored `.env.local`, set `CHECKOUT_MODE=mock` and `CHECKOUT_ORIGIN=http://127.0.0.1:3010`, then start development on that exact host and port:

```powershell
node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3010
```

Open `/booking/checkout`. This explicitly fictional preview creates no Hostaway reservation or charge and collects no card details. Production/test/live payment activation is not implemented. See [integration evidence and remaining prerequisites](../docs/hostaway-checkout-contract.md) before any external integration work.

Loopback network binding is mandatory: do not expose the preview through `0.0.0.0`, a public proxy or port forwarding. Host/Origin checks do not authenticate arbitrary remote HTTP clients. Web Locks serializes initial session creation across browser tabs; browsers without Web Locks support single-tab initialization only. Quotes expire for new submissions after 15 minutes, while submitted attempts/results have a 24-hour recovery window.

Run `npm run test:checkout` to check local state, validation, ownership and concurrent idempotency. Existing Guest Portal tests can be included with `node --test src/lib/guest-portal/*.test.mjs src/lib/checkout/*.test.mjs`.
