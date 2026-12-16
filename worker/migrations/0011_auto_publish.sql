-- Auto-publish gate (ADR-004 amendment). The brand gate may approve a draft at
-- job completion and enqueue it for publication: production only, with
-- content_automation_settings.auto_publish_enabled = 1, validation passed and
-- zero blocking warnings. auto_approved records on the article row that the
-- approval was automatic rather than human, so the audit trail can always tell
-- the two apart. Defaults keep the existing behaviour everywhere: nothing
-- auto-approves until a production operator switches the setting on.

ALTER TABLE "content_automation_settings" ADD COLUMN "auto_publish_enabled" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "content_articles" ADD COLUMN "auto_approved" INTEGER NOT NULL DEFAULT 0;
