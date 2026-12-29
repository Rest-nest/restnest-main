# Production handover integration

Base `4c0db83`. Archive `restnest-prod-only-2026-12-27.tar.gz` (SHA-256 `8ff0e47a2f2f77c228af8e628fffc310be9202f060bc0f8621a77ce1caa24bee`).
All 19 manifest entries were verified. The review diff is a comparison only.
Keep the existing dashboard, Guest Portal, Hostaway, booking filters, blog deletion hook and role-specific CRM routes. No database migration, DNS change, publication job or live service configuration is part of this patch.

## Configuration

Keep both global Worker origins (`VITE_RESTNEST_API_ORIGIN` and `RESTNEST_API_ORIGIN`) empty on the Supabase deployment. Do not point test builds at production.

| Scope | Variable | Production configuration after approval |
| --- | --- | --- |
| Dashboard build | VITE_CONTENT_API_ORIGIN | https://content.restnest.ca |
| Dashboard build | VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY | Existing dashboard project |
| Next runtime | RESTNEST_CRM_API_ORIGIN | https://content.restnest.ca |
| Next build | NEXT_PUBLIC_FIRST_PARTY_ANALYTICS_ENABLED | true after consent and database checks |
| Next build | NEXT_PUBLIC_ANALYTICS_CONSENT_BANNER_ENABLED | true |
| Next build | NEXT_PUBLIC_SYNC_ANALYTICS_CONSENT | false for local-only consent storage |
| Next build and runtime | NEXT_PUBLIC_SUPABASE_URL | Same project as dashboard |
| Next runtime | SUPABASE_SERVICE_ROLE_KEY | Inject server-side through hosting secret management |
| Next runtime | ANALYTICS_ALLOWED_ORIGINS | Exact comma-separated public origins if behind a reverse proxy |

The dedicated origin leaves the dashboard on Supabase. Only Owner CRM and Content Studio use the Worker. Verify existing admin_user_roles entries before enabling hybrid mode. Missing roles do not grant admin access in this mode. The Worker must recognize the same Supabase project and the appropriate existing restnest_panel claim, allow credentialed dashboard CORS, and maintain the CRM agent mapping. Confirm D1 bindings and the existing content runner with its operator. Queue access alone does not demonstrate that articles can be generated or published.

## Verification

1. Run npm test and npm run build at the root and in restnest-nextjs. Run node --test worker/scripts/*.test.mjs from the root.
2. On isolated services, confirm that agents see Today and Clients, regular admins cannot enter Content Studio, and super admins can load topics, drafts, settings and jobs. Verify guest booking filters with Supabase. Use synthetic enquiries only.
3. Check page_views has UUID id, session_id, visitor_id and the columns in supabase/migrations/20260204_create_analytics_tables.sql. Confirm admin read access. Declining must produce no recorder write. After acceptance verify one insert per public page, then an update on exit. Confirm the row and admin metrics directly because the endpoint returns 204 even on failure. Check that private pages and query strings are absent.
4. Preserve the previous working builds and environment. Roll back by restoring those builds and settings. Rebuild for any VITE or NEXT_PUBLIC flag changes. No SQL rollback is needed.
