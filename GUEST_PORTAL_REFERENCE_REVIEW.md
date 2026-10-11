# Guest portal reference review — 5 October 2026

Reviewed all 28 screenshots supplied by Waseem: guest pages 151533–151807 and admin pages 151940–152044. Screenshots show visible states, not every possible interaction behind each button.

| Reference surface | Local implementation | Remaining work |
| --- | --- | --- |
| Home, rewards overview, upcoming and past stays | Guest welcome, Journey rewards entry, stay details, demo stay groups, verified email history | Real history and listing mapping acceptance |
| Invoices, document viewing/download | Demo invoice detail with print/save PDF; real screen explains unpublished documents | Official invoice source, authorisation after checkout and downloads |
| Rewards balances and activity, redemption, holds and reversals | Journey remains the selected provider; no synthetic live balance | Journey partner integration for wallet, activity, awards, holds, redemptions and refunds |
| Missing points/support | Booking-scoped guest request API and host reply workflow, demo preview | Staging migration, staff roles and guest acceptance test |
| Membership and marketing preferences | Existing admin guest marketing consent; Journey manages membership | Approved consent and membership integration with Journey |
| Experiences and stay extras | Area/global service catalog; guest requests; admin draft/publish; fictional preview | Real service content, fulfilment process, payments and Journey eligibility |
| Local guide | Area recommendations and category filters | Real guide content and client guide's Review tools screens |
| Help and FAQ | FAQ, request form, request status and host replies | Notification delivery and monitored support process |
| Admin Today / Bookings | Existing booking records, search, status filters and dashboard totals; fictional preview | Hostaway sync verification; exact authorised door window status |
| Admin Homes / Guests | Existing guest profiles and guide editor with shared area content; operations homes overview | Per-property guide content review |
| Admin Rewards overview/rules/transactions/refunds/offers/support/integration | Journey explanation and existing support/catalog tools | Provider integration; do not reproduce the prototype ledger as a second rewards program |
| Admin Settings | Displays agreed server rules and outstanding integration requirements | Future audited policy editor if approved |

The screenshot settings hide addresses until 48 hours before arrival and retain stay access for 2 hours after checkout. The approved brief instead allows pre-arrival access and ends stay access at checkout, retaining account history. The screenshot's independent points conversion rate also differs from Waseem's Journey decision. Those prototype settings are not applied automatically.

## Local review

- Guest: `http://localhost:3000/guest` → **Try a demo guest**. Review Home, Invoices, Rewards, Property guide, Payments, Booking history, Experiences, Local guide and Help.
- Admin: `http://localhost:5173` → existing **Guests** tab → **Guest portal**. The initial workspace is a fictional preview. Requests and service changes in preview stay in memory and reset when the component is left.
- Database operations are disabled until `VITE_ENABLE_GUEST_PORTAL_OPERATIONS=true`. Apply `20261005000000_guest_services_support.sql` only to isolated staging after the guide and staff-role migrations. Assign an explicit `admin` or `super_admin` row in `admin_user_roles` before testing. New tables grant no public read access; guest APIs use the server service role and verify the reservation on each request.
- Enable both server/public service and support flags only after staging checks. Services shown in the guest portal are eligible for its verified property's assigned area or are global. Requests do not confirm bookings, take payments, or award points. Admin replies appear in Help; email notifications are not yet implemented.

No production deployment, migration, charge, reservation creation or external message was performed by this work. Official invoices, actual checkout and embedded Journey tools remain integration work, not completed features.
