# Guest rewards deployment and verification

Coolify hosts staging only. Production runs on Plesk. Deploy this Guest Portal
work from staging only after review; do not merge unrelated Guest Portal changes
into the existing main production site.

## Manual credits

Apply `20261220010000_manual_guest_points.sql` before deploying the dashboard.
Verify that the dashboard's `VITE_SUPABASE_URL` and the Guest App's
`GUEST_SUPABASE_URL` (fallback `NEXT_PUBLIC_SUPABASE_URL`) reach the same
rewards database. Build with `VITE_ENABLE_GUEST_PORTAL_OPERATIONS=true`.

In Rewards → Overview, select an existing wallet by email and choose Add points.
Admins and super admins can credit 1–1,000,000 whole points per operation.
The reason appears in the guest's activity, so keep private notes out of it.
Review the guest, amount and projected balance before confirming.

Retry a network failure in the same dialog to reuse its request ID. If the
dialog was closed, check Transactions before creating another credit. Confirm
one adjustment with the admin ID and reason, then reload guest Rewards and
verify the available balance increased once and reserved points stayed fixed.
Manual entries have no reservation ID, so stay reconciliation skips them.

## Eligibility and reconciliation

- Only confirmed, completed, fully paid CAD stays earn points.
- Eligible accommodation excludes taxes and fees: 2 points per CAD, rounded down.
- Cancellation, an unpaid balance or a future checkout reverses previously earned
  points when the reservation data supports that decision.
- Missing checkout or accommodation data is not guessed. Unverified reservations
  are skipped; they must be checked if an award is expected.
- Repeated runs apply only the difference in earned points. Redemption debits do
  not count as a reduction of the earned amount.
- A reversal exceeding the available wallet balance fails explicitly. Review
  those accounts before launch; the system does not silently erase the deficit
  or introduce negative balances. The scheduled job exits unsuccessfully for
  account failures, while processing the remaining accounts.

## Release order

1. Back up the guest portal database.
2. Apply `supabase/migrations/20261130000000_guest_reward_reconciliation_cycles.sql`
   to the **guest portal database**, using the function owner's migration role.
   This is independent of the admin database. The migration preserves existing
   entries and wallet balances.
3. Deploy the staging application code. The container includes
   `scripts/sync-guest-rewards.mjs`.
4. Keep `CHECKOUT_MODE=staging` and Stripe sandbox credentials. Rewards sync reads
   Hostaway and updates the RestNest rewards database; it does not create
   Hostaway reservations or charge Stripe.
5. Configure and run the scheduled task below. Check the aggregate output and
   resolve failures before enabling its regular schedule.

## Coolify staging scheduled task

Application: `restnest-guest-staging` (Guest Next.js container, not admin).

- Command: `node /app/scripts/sync-guest-rewards.mjs`
- Frequency: `*/30 * * * *`
- Timeout: 1500 seconds; enable failure notifications/monitoring.
- Runtime secret: `GUEST_REWARDS_SYNC_SECRET` (at least 32 random characters).
- Optional origin: `GUEST_REWARDS_SYNC_ORIGIN=http://127.0.0.1:3000`.

The script obtains the secret from the container environment, follows every
account page and logs only aggregate counts. A nonzero exit or `failed > 0`
requires review. Never paste the secret in the command, URL, browser or logs.

## Plesk production preparation (not enabled by this change)

When the full Guest Portal is approved for production, include
`scripts/sync-guest-rewards.mjs` in the deployed standalone application. Next.js
standalone output does not automatically copy this script. Apply the migration
to the production **guest portal** database and provision a distinct sync secret.

Create a Plesk Scheduled Task under the site system user, every 30 minutes. Use
the site's actual Node binary and application directory, for example:

```sh
cd /actual/application/root && /actual/node/bin/node --env-file=/private/rewards.env scripts/sync-guest-rewards.mjs
```

The private file must be outside the public document root, readable only by the
site user, and contain `GUEST_REWARDS_SYNC_ORIGIN` (the final production origin)
and `GUEST_REWARDS_SYNC_SECRET`. Plesk scheduled processes do not automatically
inherit the Node application's custom environment. Use a scheduler lock such
as `flock` to avoid overlapping runs, and configure failure monitoring.

Do not enable this task or switch checkout/payment modes merely because staging
tests pass. Verify production database mapping, Hostaway writes, webhook delivery,
refund handling and account reconciliation as part of the separate go-live plan.

## Verification performed

The automated tests cover eligibility, cancellation mapping, paging, repeat sync,
and scheduled-job error reporting. For SQL verification, load the candidate
migration inside `BEGIN`, run
`restnest-nextjs/scripts/rewards-ledger-transaction-test.sql`, then `ROLLBACK`.
This checks awards, reversals, repeated re-awards, account isolation and redeemed
points against PostgreSQL without persisting fixture accounts or replacing the
deployed function.

## Staging checkout and e-transfer

Apply `supabase/migrations/20261130010000_staging_etransfer.sql` to the
staging database that owns `bookings` and `staging_checkout_attempts`.
Checkout rewards require that database to also own the guest rewards wallet.
Deploy the Guest site and Admin Dashboard together after applying the SQL.

- In checkout, a returning guest can verify the email used for this booking
  and see the reward balance. Points can reduce the staging e-transfer amount
  in increments of 100, up to 10% of eligible accommodation after discounts.
- The checkout shows the recipient, reference, and amount. Leave the transfer
  unsent in staging. The booking stays tentative while the points are reserved.
- In the Admin Dashboard, open Guest Portal > Bookings > booking details.
  Confirm receipt to mark the booking paid and redeem the points, or cancel
  the transfer to release the points. Keep unresolved transfers in this queue
  until an administrator confirms or cancels them.
- In Guest Portal > Payments, add a card via Stripe Sandbox. Only a signed-in
  guest using the same email can use saved cards in a new Stripe checkout.
- Test account isolation, repeated confirmation, cancel/release, payment
  status and totals in the guest portal, and the existing Stripe checkout.
- Hostaway remains read-only for staging checkout. Before launch, validate
  the approved Hostaway flow for recording an actual received offline payment,
  duplicate protection, payment status and currency reconciliation. Staging
  checkout points currently apply to e-transfer.

Optional paid add-ons are configured in Hostaway under Listings > Edit >
Price & Fees > Add Upsell. Guest Portal purchases for those add-ons are managed
through Hostaway. RestNest concierge services are configured in Services.
