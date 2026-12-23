-- Owner CRM full journey — the photographer directory behind the Team view.
-- Staging D1 (SQLite dialect: TEXT ids, TEXT ISO timestamps, INTEGER booleans).
-- Idempotent (CREATE … IF NOT EXISTS), matching the 0008/0009/0012 contract.
-- Apply with scripts/crm-db-migrate.sh, never `wrangler d1 migrations apply`
-- (0001–0007 were never recorded in d1_migrations).
--
-- Added 2026-12-21 with the full-journey build. The Photography stage has always
-- told the agent to "choose a photographer from the approved city list", and the
-- Team view is where that list is managed; until now the list existed only in the
-- reference demo and in the stage copy, with nothing behind it.
--
-- Scope note (D-024): this migration is for the STAGING D1 only. Production
-- shipping is a separate, owner-approved step and is deliberately not part of it.

-- One row per photographer. `cities` is a JSON array of the same five city names
-- crm_agent_cities and crm_clients allow; it is validated in
-- worker/src/crm.mjs (validatePhotographerBody) rather than by CHECK, because
-- SQLite cannot constrain the members of a JSON array.
CREATE TABLE IF NOT EXISTS "crm_photographers" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "email" TEXT,
  "phone" TEXT,
  "cities" TEXT NOT NULL DEFAULT '[]',
  "notes" TEXT,
  "is_active" INTEGER NOT NULL DEFAULT 1,
  "created_at" TEXT NOT NULL DEFAULT (datetime('now')),
  "updated_at" TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "idx_crm_photographers_active" ON "crm_photographers" ("is_active");

-- The launch stages have been openable through /crm/* ever since 0012 (its stage
-- CHECK lists all ten), so widening the journey to photography → website →
-- hostaway → live needs no schema change here — only the pipeline definition and
-- the UI. This file adds nothing else on purpose: an empty directory is a valid
-- starting state, and the Team view renders it as one.
