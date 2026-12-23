-- Public-site analytics moved from Supabase to D1.
-- Mirrors the columns the Next.js site writes (analytics_events / analytics_consent).

CREATE TABLE IF NOT EXISTS "analytics_events" (
  "id" TEXT NOT NULL,
  "created_at" TEXT NOT NULL,
  "event_name" TEXT NOT NULL,
  "event_version" INTEGER,
  "occurred_at" TEXT NOT NULL,
  "visitor_id" TEXT,
  "session_id" TEXT,
  "page_path" TEXT,
  "referrer" TEXT,
  "source" TEXT,
  "medium" TEXT,
  "campaign" TEXT,
  "property_id" TEXT,
  "article_id" TEXT,
  "event_properties" TEXT NOT NULL DEFAULT '{}',
  "consent_state" TEXT NOT NULL DEFAULT '{}',
  "deduplication_key" TEXT,
  PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "idx_analytics_events_dedup"
  ON "analytics_events" ("deduplication_key");
CREATE INDEX IF NOT EXISTS "idx_analytics_events_occurred"
  ON "analytics_events" ("occurred_at");
CREATE INDEX IF NOT EXISTS "idx_analytics_events_name"
  ON "analytics_events" ("event_name");

CREATE TABLE IF NOT EXISTS "analytics_consent" (
  "consent_identifier" TEXT NOT NULL,
  "consent_categories" TEXT NOT NULL DEFAULT '{}',
  "policy_version" TEXT,
  "consented_at" TEXT,
  "updated_at" TEXT NOT NULL,
  PRIMARY KEY ("consent_identifier")
);
