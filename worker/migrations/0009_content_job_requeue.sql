-- A finished job must not block the next one.
--
-- 0008 put an unconditional partial UNIQUE index on
-- content_generation_jobs.idempotency_key. queueGenerationJob only reuses a row
-- whose status is 'queued' or 'running', so a second POST /admin/content/generate
-- for a topic whose job had already ended inserted the same key and died on the
-- index: 500 enqueue_failed, "UNIQUE constraint failed:
-- content_generation_jobs.idempotency_key". That is what the Content Studio
-- "Generate" button does on any topic it has drafted once — including one whose
-- draft failed, which is precisely the topic a person wants to retry. Production
-- symptom on staging 2026-12-05, on topic cff4ae37 after three rejected drafts.
--
-- The invariant the queue needs is about pending work: one live job per topic per
-- prompt version. Terminal rows are history — attempt_count and last_error stay
-- readable for review instead of being overwritten by a requeue — so the index
-- scopes to the two live states and the same key is free again afterwards.
--
-- The predicate is queueGenerationJob's reuse query (worker/src/index.ts) and must
-- stay identical to it: widening either one alone reintroduces the 500.
--
-- Idempotent, like every file here, so it can be re-applied.

DROP INDEX IF EXISTS "idx_content_jobs_idempotency";

CREATE UNIQUE INDEX IF NOT EXISTS "idx_content_jobs_idempotency"
  ON "content_generation_jobs" ("idempotency_key")
  WHERE "idempotency_key" IS NOT NULL AND "status" IN ('queued', 'running');
