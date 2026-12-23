-- Staging-only media object index for R2. Supabase Storage bytes are not in the export.

CREATE TABLE IF NOT EXISTS "media_objects" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "source_bucket" TEXT,
  "source_key" TEXT,
  "r2_key" TEXT NOT NULL UNIQUE,
  "public_url" TEXT NOT NULL,
  "content_type" TEXT,
  "size_bytes" INTEGER,
  "sha256" TEXT,
  "uploaded_by" TEXT REFERENCES "users" ("id") ON DELETE SET NULL,
  "created_at" TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS "idx_media_objects_source" ON "media_objects" ("source_bucket", "source_key");
CREATE INDEX IF NOT EXISTS "idx_media_objects_created_at" ON "media_objects" ("created_at");
