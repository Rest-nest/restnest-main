-- The production publication bridge (phase 7, D-020) turns content_publication_jobs
-- from a staging audit record into a real queue: a publish enqueues, the runner
-- claims, and the outcome is reported back. Two columns the 0008 record-keeping
-- insert never needed carry that cycle -- claimed_at marks a running row for the
-- stale reaper, updated_at ages it -- and the queue index is the same one the
-- generation queue got, so taking the oldest queued row is a lookup, not a scan.
--
-- Staging is unaffected: its publish still writes the 'success' record in the same
-- request, and these columns simply stay NULL there.

ALTER TABLE "content_publication_jobs" ADD COLUMN "claimed_at" TEXT;
ALTER TABLE "content_publication_jobs" ADD COLUMN "updated_at" TEXT;

CREATE INDEX IF NOT EXISTS "idx_content_publication_queue"
  ON "content_publication_jobs" ("status", "created_at");
