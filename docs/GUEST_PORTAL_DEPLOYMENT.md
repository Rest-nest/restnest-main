# Guest Portal deployment settings

Use these settings for the Guest Portal test or production environment only after the related Supabase migrations have been applied.

```env
GUEST_PORTAL_GUIDES_ENABLED=true
NEXT_PUBLIC_GUEST_GUIDES_ENABLED=true
GUEST_PORTAL_DOOR_CODES_ENABLED=true
NEXT_PUBLIC_GUEST_DOOR_CODES_ENABLED=true
GUEST_PORTAL_PAYMENTS_ENABLED=true
NEXT_PUBLIC_GUEST_PAYMENTS_ENABLED=true
GUEST_PORTAL_HISTORY_ENABLED=true
NEXT_PUBLIC_GUEST_HISTORY_ENABLED=true
GUEST_PORTAL_SERVICES_ENABLED=true
NEXT_PUBLIC_GUEST_SERVICES_ENABLED=true
GUEST_PORTAL_SUPPORT_ENABLED=true
NEXT_PUBLIC_GUEST_SUPPORT_ENABLED=true
GUEST_PORTAL_SETTINGS_ENABLED=true
GUEST_PORTAL_HOME_DETAILS_ENABLED=true
GUEST_REWARDS_SYNC_SECRET=use-a-random-server-only-value-at-least-32-characters
GUEST_HOSTAWAY_SYNC_SECRET=use-a-different-random-server-only-value-at-least-32-characters
```

## Before enabling

1. Apply the migrations listed below to the target database in the documented order.
2. Confirm the server-only Hostaway, Supabase service-role, OTP, origin, and email-provider variables are configured.
3. Build the Next.js application after adding the `NEXT_PUBLIC_` variables because they are embedded at build time.
4. Verify email sign-in, reservation linking, booking history, guide access, the 24-hour sensitive-information window, payments, services, support, and rewards before sharing the test link.
5. Schedule `node scripts/sync-guest-rewards.mjs` after checkout processing. It authenticates `POST /api/guest/rewards/sync` and follows every `nextCursor`; a single POST processes only one account batch. See [rewards operations](GUEST_REWARDS_OPERATIONS.md) for separate Coolify staging and Plesk production setup. Repeating the sync is safe and does not duplicate points.
6. Schedule `POST /api/guest/hostaway-sync` with its own bearer secret so Hostaway guests and bookings remain separated from unconverted CRM prospects. Synced bookings carry a stable Hostaway ID and are upserted rather than duplicated.

## Required database migrations

Apply these migrations to the test database in this exact order. Do not skip or reorder them because later reward and synchronization migrations depend on tables and functions created by earlier files.

### Existing schema prerequisites

These migrations are prerequisites. If the test database was created from the current project schema and they already appear in the Supabase migration history, do not run them again manually.

1. `20251202000000_add_hostaway_fields.sql` — adds Hostaway identifiers to properties.
2. `20260209000001_create_crm_tables.sql` — creates the guests and bookings tables used by the CRM synchronization.
3. `20260712000000_create_admin_user_roles.sql` — creates the staff role table used by Guest Portal policies.
4. `20260715000000_admin_user_management.sql` — completes the admin user and role setup.

### Guest Portal migrations

Run every migration in this list:

1. `20261004000000_guest_portal_auth.sql` — verification challenges, sessions and login rate limits.
2. `20261004001000_guest_guides.sql` — areas, shared recommendations and property guides.
3. `20261005000000_guest_services_support.sql` — service offers, concierge requests and guest support.
4. `20261005001000_guest_portal_settings.sql` — access-window settings.
5. `20261006000000_guest_home_guide_details.sql` — detailed property-guide fields and guide sections.
6. `20261013000000_guest_accounts_rewards.sql` — persistent guest accounts, linked bookings, reward wallets and the initial ledger.
7. `20261014000000_align_sensitive_guest_access_window.sql` — aligns address and Wi-Fi access with the confirmed 24-hour window.
8. `20261014010000_guest_reward_reconciliation.sql` — idempotent completed-stay reward reconciliation and reversal support.
9. `20261014020000_guest_reward_redemptions.sql` — point reservations and redemption requests.
10. `20261014030000_guest_rewards_admin.sql` — admin access and redemption resolution.
11. `20261014040000_hostaway_crm_sync.sql` — stable Hostaway booking identifiers and read-only synchronization metadata.

`20261004002000_invoice_payment_method.sql` belongs to the separate Accounting update and is not required to enable the Guest Portal.

## Local-only verification

The checked-in Next.js `.env` may point at the live Supabase project. Do not run migrations or synchronization commands against values from that file.

From the repository root, use the isolated local workflow:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\setup-guest-portal-local.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hostaway-listings-local.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\start-guest-portal-local.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\start-dashboard-local.ps1
```

The setup script creates an ignored project under `.local/guest-portal-supabase`, applies local copies of the migrations, and uses ports `56320` through `56329`. The listing script reads listings from Hostaway but writes them only to `http://127.0.0.1:56321`. The start script overrides every Guest Portal Supabase variable at the process level, so Next.js does not write to the live database.

- Guest Portal: `http://localhost:3000/guest`
- Local admin dashboard: `http://127.0.0.1:5173`
- Local Supabase Studio: `http://127.0.0.1:56323`

Do not run `supabase link` or `supabase db push` for this local workflow.

### Applying with the Supabase CLI

After confirming that the CLI is linked to the test project, review the target project reference before running:

```bash
supabase migration list
supabase db push
```

`supabase db push` applies every pending repository migration, including migrations outside the Guest Portal list. If the test database must receive only the Guest Portal changes, apply the SQL files above individually in order through the Supabase SQL editor instead.

### Verification after migration

Confirm that these tables exist before enabling the feature flags:

```text
guest_login_challenges
guest_login_sessions
guest_guide_areas
guest_guide_recommendations
guest_property_guides
guest_service_offers
guest_support_requests
guest_portal_settings
guest_accounts
guest_account_bookings
guest_reward_wallets
guest_reward_entries
guest_reward_redemptions
```

Also confirm that `bookings.hostaway_reservation_id`, `bookings.managed_by_hostaway`, and the reward reconciliation and redemption functions were created successfully.

Do not commit real credentials or secret values to this file.
