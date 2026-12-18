-- Owner CRM Phase 1 — sales-journey pipeline for acquiring vacation-rental owners.
-- Staging D1 (SQLite dialect: TEXT ids, TEXT ISO timestamps, INTEGER booleans).
-- Idempotent (CREATE … IF NOT EXISTS) so it is safe to re-run, matching the
-- 0008/0009 contract. Apply with scripts/crm-db-migrate.sh, never
-- `wrangler d1 migrations apply` (0001–0007 were never recorded in d1_migrations).
--
-- Phase 1 uses the first six stages (new → contact → review → visit → proposal →
-- signed); the launch stages (photography, website, hostaway, live) are Phase 2
-- but are already allowed here so no migration is needed to enable them.

CREATE TABLE IF NOT EXISTS "crm_agents" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL UNIQUE REFERENCES "users" ("id") ON DELETE CASCADE,
  "display_name" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "is_active" INTEGER NOT NULL DEFAULT 1,
  "created_at" TEXT NOT NULL DEFAULT (datetime('now')),
  "updated_at" TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY ("id")
);

-- One row per (agent, city): the cities the agent may see and work.
-- is_first_call = 1 marks this agent as the city's first-call owner for new
-- public enquiries; a partial unique index keeps at most one per city.
CREATE TABLE IF NOT EXISTS "crm_agent_cities" (
  "agent_id" TEXT NOT NULL REFERENCES "crm_agents" ("id") ON DELETE CASCADE,
  "city" TEXT NOT NULL CHECK ("city" IN ('Vancouver', 'Whistler', 'Kelowna', 'Sunshine Coast', 'Other')),
  "is_first_call" INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY ("agent_id", "city")
);

CREATE UNIQUE INDEX IF NOT EXISTS "idx_crm_agent_cities_first_call"
  ON "crm_agent_cities" ("city") WHERE "is_first_call" = 1;

CREATE INDEX IF NOT EXISTS "idx_crm_agent_cities_agent"
  ON "crm_agent_cities" ("agent_id");

CREATE TABLE IF NOT EXISTS "crm_clients" (
  "id" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (datetime('now')),
  "updated_at" TEXT NOT NULL DEFAULT (datetime('now')),
  "revision" INTEGER NOT NULL DEFAULT 1,

  -- Contact
  "first_name" TEXT NOT NULL,
  "last_name" TEXT,
  "email" TEXT,
  "phone" TEXT,
  "address" TEXT,
  "city" TEXT NOT NULL DEFAULT 'Other'
    CHECK ("city" IN ('Vancouver', 'Whistler', 'Kelowna', 'Sunshine Coast', 'Other')),

  -- Enquiry answers (from the public /owners form or manual entry)
  "property_type" TEXT,
  "bedrooms" INTEGER,
  "bathrooms" REAL,
  "current_situation" TEXT,
  "main_goal" TEXT,
  "timing" TEXT,
  "personal_use" TEXT,
  "licensing_notes" TEXT,
  "comments" TEXT,

  -- Pipeline
  "stage" TEXT NOT NULL DEFAULT 'new'
    CHECK ("stage" IN ('new', 'contact', 'review', 'visit', 'proposal', 'signed',
                       'photography', 'website', 'hostaway', 'live')),
  "status" TEXT NOT NULL DEFAULT 'active'
    CHECK ("status" IN ('active', 'later', 'won', 'closed')),
  "workflow_json" TEXT NOT NULL DEFAULT '{}',
  "routing_status" TEXT NOT NULL DEFAULT 'needs_assignment'
    CHECK ("routing_status" IN ('city_assigned', 'needs_assignment')),
  "agent_id" TEXT REFERENCES "crm_agents" ("id") ON DELETE SET NULL,
  "created_by" TEXT REFERENCES "users" ("id") ON DELETE SET NULL,

  -- Proposal state (recorded by the agent; the PDF itself lives outside the CRM)
  "proposal_sent" INTEGER DEFAULT 0,
  "proposal_status" TEXT DEFAULT 'not_requested'
    CHECK ("proposal_status" IN ('not_requested', 'sent', 'waiting', 'ready')),

  -- Follow-up / closure / signing
  "next_action" TEXT,
  "next_action_due" TEXT,
  "closed_reason" TEXT,
  "signed_reference" TEXT,
  "signed_at" TEXT,

  -- Source
  "source" TEXT DEFAULT 'website',
  "utm_source" TEXT,
  "utm_medium" TEXT,
  "utm_campaign" TEXT,
  "utm_term" TEXT,
  "utm_content" TEXT,

  -- Set when status becomes 'won' (links the owners table; owners rows are
  -- otherwise untouched by this module).
  "owner_id" TEXT REFERENCES "owners" ("id") ON DELETE SET NULL,

  PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "idx_crm_clients_status" ON "crm_clients" ("status");
CREATE INDEX IF NOT EXISTS "idx_crm_clients_stage" ON "crm_clients" ("stage");
CREATE INDEX IF NOT EXISTS "idx_crm_clients_agent" ON "crm_clients" ("agent_id");
CREATE INDEX IF NOT EXISTS "idx_crm_clients_city" ON "crm_clients" ("city");
CREATE INDEX IF NOT EXISTS "idx_crm_clients_due" ON "crm_clients" ("next_action_due");
CREATE INDEX IF NOT EXISTS "idx_crm_clients_updated" ON "crm_clients" ("updated_at" DESC);
CREATE INDEX IF NOT EXISTS "idx_crm_clients_routing" ON "crm_clients" ("routing_status")
  WHERE "routing_status" = 'needs_assignment';