-- Content automation moved out of the Supabase-era admin-server into D1.
--
-- The Postgres original (supabase/migrations/20261128000002_content_automation.sql)
-- leaned on three things D1 does not have: uuid defaults, text[] columns and row
-- level security. Here ids are generated in the handler (crypto.randomUUID),
-- list/object columns are TEXT holding JSON decoded at the boundary by
-- worker/src/row-codec.mjs, and the authorization boundary is the Worker's
-- per-handler admin check -- never a policy on these tables.
--
-- These tables are deliberately absent from ADMIN_TABLES in worker/src/index.ts.
-- The generic /admin/rows/<table> surface takes arbitrary column writes, and a
-- PATCH that set status='PUBLISHED' would walk straight past the ADR-004 rule
-- that automation may never approve or publish a draft. Content moves only
-- through /admin/content/*, which runs the state machine.

CREATE TABLE IF NOT EXISTS "content_topics" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "target_keyword" TEXT,
  "supporting_keywords" TEXT NOT NULL DEFAULT '[]',
  "search_intent" TEXT,
  "destination" TEXT,
  "related_property_ids" TEXT NOT NULL DEFAULT '[]',
  "opportunity_score" REAL,
  -- Every *_status column in this file is constrained to the states the engine
  -- knows. A status outside CONTENT_STATES is a bug in a writer, not data, and
  -- letting it reach storage would put an unrenderable row in the panel.
  "status" TEXT NOT NULL DEFAULT 'IDEA'
    CHECK ("status" IN ('IDEA', 'PLANNED', 'RESEARCHING', 'GENERATING', 'DRAFT', 'VALIDATING',
      'FAILED_VALIDATION', 'READY_FOR_REVIEW', 'REVISION_REQUESTED', 'REJECTED', 'APPROVED',
      'SCHEDULED', 'PUBLISHED', 'ARCHIVED')),
  "planned_date" TEXT,
  "created_at" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL,
  PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "idx_content_topics_status" ON "content_topics" ("status", "created_at");

CREATE TABLE IF NOT EXISTS "content_generation_jobs" (
  "id" TEXT NOT NULL,
  "topic_id" TEXT,
  "article_id" TEXT,
  "status" TEXT NOT NULL DEFAULT 'queued'
    CHECK ("status" IN ('queued', 'running', 'success', 'failed')),
  "provider" TEXT NOT NULL DEFAULT 'hudsai',
  "model" TEXT,
  "prompt_version" TEXT NOT NULL DEFAULT '2026-12-04',
  "attempt_count" INTEGER NOT NULL DEFAULT 0,
  "token_usage" INTEGER NOT NULL DEFAULT 0,
  "estimated_cost" REAL NOT NULL DEFAULT 0,
  "idempotency_key" TEXT,
  "last_error" TEXT,
  "claimed_at" TEXT,
  "started_at" TEXT,
  "completed_at" TEXT,
  "created_at" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL,
  PRIMARY KEY ("id")
);

-- The runner's claim is a conditional UPDATE on (status='queued'); this is the
-- index that makes taking the oldest queued job cheap instead of a scan.
CREATE INDEX IF NOT EXISTS "idx_content_jobs_queue" ON "content_generation_jobs" ("status", "created_at");
CREATE UNIQUE INDEX IF NOT EXISTS "idx_content_jobs_idempotency"
  ON "content_generation_jobs" ("idempotency_key")
  WHERE "idempotency_key" IS NOT NULL;

CREATE TABLE IF NOT EXISTS "content_articles" (
  "id" TEXT NOT NULL,
  "topic_id" TEXT,
  "title" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "excerpt" TEXT NOT NULL DEFAULT '',
  "body" TEXT NOT NULL DEFAULT '',
  "category" TEXT,
  "target_keyword" TEXT,
  "supporting_keywords" TEXT NOT NULL DEFAULT '[]',
  "meta_title" TEXT,
  "meta_description" TEXT,
  "canonical_url" TEXT,
  "featured_image_url" TEXT,
  -- Same list as content_topics above. The ADR-004 guarantee itself does not
  -- live here -- it is content_automation_settings.approval_required = 1 and the
  -- actor rules in the module -- but an unpublished article cannot be stored as
  -- something the state machine never produces.
  "status" TEXT NOT NULL DEFAULT 'IDEA'
    CHECK ("status" IN ('IDEA', 'PLANNED', 'RESEARCHING', 'GENERATING', 'DRAFT', 'VALIDATING',
      'FAILED_VALIDATION', 'READY_FOR_REVIEW', 'REVISION_REQUESTED', 'REJECTED', 'APPROVED',
      'SCHEDULED', 'PUBLISHED', 'ARCHIVED')),
  "source_type" TEXT NOT NULL DEFAULT 'automation'
    CHECK ("source_type" IN ('automation', 'human')),
  "generated_by_job_id" TEXT,
  "language" TEXT NOT NULL DEFAULT 'en',
  "brand_voice" TEXT,
  "image_license" TEXT,
  "approved_by" TEXT,
  "approved_at" TEXT,
  "published_at" TEXT,
  "blog_post_id" TEXT,
  "scheduled_at" TEXT,
  "validation_report" TEXT NOT NULL DEFAULT '{}',
  "created_at" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL,
  PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "idx_content_articles_slug" ON "content_articles" ("slug");
CREATE INDEX IF NOT EXISTS "idx_content_articles_status" ON "content_articles" ("status", "updated_at");
CREATE INDEX IF NOT EXISTS "idx_content_articles_topic" ON "content_articles" ("topic_id");

CREATE TABLE IF NOT EXISTS "content_research_sources" (
  "id" TEXT NOT NULL,
  "article_id" TEXT,
  "topic_id" TEXT,
  "source_title" TEXT NOT NULL,
  "source_url" TEXT NOT NULL,
  "publisher" TEXT,
  "retrieved_at" TEXT NOT NULL,
  "claim_summary" TEXT,
  "verification_status" TEXT NOT NULL DEFAULT 'pending'
    CHECK ("verification_status" IN ('pending', 'verified', 'rejected')),
  "created_at" TEXT NOT NULL,
  PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "idx_content_sources_topic" ON "content_research_sources" ("topic_id");
CREATE INDEX IF NOT EXISTS "idx_content_sources_article" ON "content_research_sources" ("article_id");

CREATE TABLE IF NOT EXISTS "content_reviews" (
  "id" TEXT NOT NULL,
  "article_id" TEXT NOT NULL,
  "reviewer_id" TEXT,
  "status" TEXT NOT NULL CHECK ("status" IN ('approved', 'revision_requested', 'rejected')),
  "comments" TEXT,
  "quality_report" TEXT NOT NULL DEFAULT '{}',
  "reviewed_at" TEXT NOT NULL,
  PRIMARY KEY ("id")
);

-- Immutable human review history: every approval is attributed to a reviewer, so
-- an article's audit trail cannot be rewritten after the fact.
CREATE INDEX IF NOT EXISTS "idx_content_reviews_article" ON "content_reviews" ("article_id", "reviewed_at");

CREATE TABLE IF NOT EXISTS "content_article_revisions" (
  "id" TEXT NOT NULL,
  "article_id" TEXT NOT NULL,
  "revision_number" INTEGER NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "seo_metadata" TEXT NOT NULL DEFAULT '{}',
  "editor_id" TEXT,
  "change_summary" TEXT,
  "created_at" TEXT NOT NULL,
  PRIMARY KEY ("id"),
  UNIQUE ("article_id", "revision_number")
);

CREATE TABLE IF NOT EXISTS "content_publication_jobs" (
  "id" TEXT NOT NULL,
  "article_id" TEXT NOT NULL,
  "scheduled_at" TEXT,
  "status" TEXT NOT NULL DEFAULT 'queued'
    CHECK ("status" IN ('queued', 'running', 'success', 'failed')),
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "published_at" TEXT,
  "last_error" TEXT,
  "idempotency_key" TEXT,
  "created_at" TEXT NOT NULL,
  PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "idx_content_publication_article" ON "content_publication_jobs" ("article_id");

CREATE TABLE IF NOT EXISTS "content_media" (
  "id" TEXT NOT NULL,
  "article_id" TEXT NOT NULL,
  "storage_key" TEXT NOT NULL,
  "media_type" TEXT NOT NULL DEFAULT 'image',
  "alt_text" TEXT,
  "caption" TEXT,
  "attribution" TEXT,
  "license_status" TEXT NOT NULL DEFAULT 'unverified'
    CHECK ("license_status" IN ('unverified', 'licensed', 'owned', 'rejected')),
  "created_at" TEXT NOT NULL,
  PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "idx_content_media_article" ON "content_media" ("article_id");

CREATE TABLE IF NOT EXISTS "content_automation_settings" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "weekly_target" INTEGER NOT NULL DEFAULT 5 CHECK ("weekly_target" BETWEEN 0 AND 50),
  -- ADR-004: the column exists because the settings editor reads it, and the
  -- Worker refuses to store false for it. Approval is not switchable.
  "approval_required" INTEGER NOT NULL DEFAULT 1 CHECK ("approval_required" = 1),
  "preferred_categories" TEXT NOT NULL DEFAULT '[]',
  "target_destinations" TEXT NOT NULL DEFAULT '[]',
  "preferred_word_count" INTEGER NOT NULL DEFAULT 1200 CHECK ("preferred_word_count" BETWEEN 300 AND 5000),
  "schedule_configuration" TEXT NOT NULL DEFAULT '{}',
  "generation_enabled" INTEGER NOT NULL DEFAULT 0,
  "cost_limit" REAL NOT NULL DEFAULT 0,
  "default_language" TEXT NOT NULL DEFAULT 'en',
  "brand_voice" TEXT,
  "approved_source_domains" TEXT NOT NULL DEFAULT '[]',
  "image_license" TEXT,
  "updated_at" TEXT NOT NULL,
  "updated_by" TEXT,
  PRIMARY KEY ("id")
);

INSERT INTO "content_automation_settings" ("id", "updated_at", "brand_voice", "image_license")
VALUES (
  'default',
  '2026-12-04T00:00:00.000Z',
  'Warm, precise, locally informed; no unverified claims.',
  'Unverified — do not publish without review.'
)
ON CONFLICT ("id") DO NOTHING;
