-- Staging-only guest portal challenge and session tables.

CREATE TABLE IF NOT EXISTS "guest_login_challenges" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "email" TEXT NOT NULL,
  "reservation_id" TEXT NOT NULL,
  "code_hash" TEXT NOT NULL,
  "expires_at" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "consumed_at" TEXT,
  "created_at" TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS "guest_login_sessions" (
  "token_hash" TEXT NOT NULL PRIMARY KEY,
  "email" TEXT NOT NULL,
  "reservation_id" TEXT NOT NULL,
  "expires_at" TEXT NOT NULL,
  "revoked_at" TEXT,
  "created_at" TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS "idx_guest_login_challenges_created_at" ON "guest_login_challenges" ("created_at");
CREATE INDEX IF NOT EXISTS "idx_guest_login_sessions_expires_at" ON "guest_login_sessions" ("expires_at");
