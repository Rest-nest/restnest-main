-- Generated from the read-only production export. Schema only; no row data.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS "users" (
  "id" TEXT NOT NULL,
  "aud" TEXT,
  "role" TEXT,
  "email" TEXT,
  "email_confirmed_at" TEXT,
  "invited_at" TEXT,
  "confirmation_sent_at" TEXT,
  "recovery_sent_at" TEXT,
  "email_change_sent_at" TEXT,
  "last_sign_in_at" TEXT,
  "raw_app_meta_data" TEXT,
  "raw_user_meta_data" TEXT,
  "is_super_admin" INTEGER,
  "created_at" TEXT,
  "updated_at" TEXT,
  "phone" TEXT,
  "phone_confirmed_at" TEXT,
  "phone_change_sent_at" TEXT,
  "confirmed_at" TEXT,
  "email_change_confirm_status" INTEGER DEFAULT 0,
  "banned_until" TEXT,
  "reauthentication_sent_at" TEXT,
  "is_sso_user" INTEGER NOT NULL DEFAULT 0,
  "deleted_at" TEXT,
  "is_anonymous" INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "accounting_owners" (
  "id" TEXT NOT NULL,
  "created_at" TEXT,
  "updated_at" TEXT,
  "name" TEXT NOT NULL,
  "contact" TEXT,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "accounting_houses" (
  "id" TEXT NOT NULL,
  "created_at" TEXT,
  "updated_at" TEXT,
  "name" TEXT NOT NULL,
  "region" TEXT NOT NULL,
  "owner_id" TEXT,
  PRIMARY KEY ("id"),
  FOREIGN KEY ("owner_id") REFERENCES "accounting_owners" ("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "accounting_bookings" (
  "id" TEXT NOT NULL,
  "created_at" TEXT,
  "updated_at" TEXT,
  "house_id" TEXT,
  "house_name" TEXT,
  "guest" TEXT NOT NULL,
  "check_in" TEXT NOT NULL,
  "check_out" TEXT NOT NULL,
  "owner_net" NUMERIC NOT NULL,
  PRIMARY KEY ("id"),
  FOREIGN KEY ("house_id") REFERENCES "accounting_houses" ("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "accounting_invoices" (
  "id" TEXT NOT NULL,
  "created_at" TEXT,
  "updated_at" TEXT,
  "vendor" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "date" TEXT NOT NULL,
  "amount" NUMERIC NOT NULL,
  "type" TEXT NOT NULL,
  "owner_id" TEXT,
  "owner_name" TEXT,
  "house_note" TEXT,
  "note" TEXT,
  "status" TEXT NOT NULL,
  "created_by" TEXT,
  "file_url" TEXT,
  "file_name" TEXT,
  "google_drive_sync" INTEGER DEFAULT 0,
  "google_drive_file_id" TEXT,
  "google_drive_link" TEXT,
  "last_synced_to_drive" TEXT,
  "house_id" TEXT,
  "house_name" TEXT,
  "group_id" TEXT,
  "payment_method" TEXT,
  PRIMARY KEY ("id"),
  FOREIGN KEY ("house_id") REFERENCES "accounting_houses" ("id") ON DELETE SET NULL,
  FOREIGN KEY ("owner_id") REFERENCES "accounting_owners" ("id") ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS "accounting_expenses" (
  "id" TEXT NOT NULL,
  "created_at" TEXT,
  "updated_at" TEXT,
  "house_id" TEXT,
  "house_name" TEXT,
  "description" TEXT NOT NULL,
  "date" TEXT NOT NULL,
  "amount" NUMERIC NOT NULL,
  "invoice_id" TEXT,
  "owner_id" TEXT,
  PRIMARY KEY ("id"),
  FOREIGN KEY ("house_id") REFERENCES "accounting_houses" ("id") ON DELETE CASCADE,
  FOREIGN KEY ("invoice_id") REFERENCES "accounting_invoices" ("id") ON DELETE CASCADE,
  FOREIGN KEY ("owner_id") REFERENCES "accounting_owners" ("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "accounting_payouts" (
  "id" TEXT NOT NULL,
  "created_at" TEXT,
  "updated_at" TEXT,
  "owner_id" TEXT,
  "date" TEXT NOT NULL,
  "method" TEXT NOT NULL,
  "amount" NUMERIC NOT NULL,
  PRIMARY KEY ("id"),
  FOREIGN KEY ("owner_id") REFERENCES "accounting_owners" ("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "activities" (
  "id" TEXT NOT NULL,
  "created_at" TEXT,
  "entity_type" TEXT NOT NULL,
  "entity_id" TEXT NOT NULL,
  "activity_type" TEXT NOT NULL,
  "activity_date" TEXT,
  "subject" TEXT,
  "description" TEXT,
  "notes" TEXT,
  "direction" TEXT,
  "duration_minutes" INTEGER,
  "created_by" TEXT,
  "is_follow_up_required" INTEGER DEFAULT 0,
  "follow_up_date" TEXT,
  "is_completed" INTEGER DEFAULT 0,
  "completed_at" TEXT,
  "attachments" TEXT,
  PRIMARY KEY ("id"),
  FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS "admin_user_roles" (
  "user_id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'super_admin',
  "updated_at" TEXT NOT NULL,
  PRIMARY KEY ("user_id"),
  FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "amenities" (
  "id" TEXT NOT NULL,
  "created_at" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "icon" TEXT,
  "display_order" INTEGER DEFAULT 0,
  "is_active" INTEGER DEFAULT 1,
  PRIMARY KEY ("id"),
  UNIQUE ("name")
);

CREATE TABLE IF NOT EXISTS "blog_posts" (
  "id" TEXT NOT NULL,
  "created_at" TEXT,
  "updated_at" TEXT,
  "title" TEXT,
  "slug" TEXT,
  "excerpt" TEXT,
  "content" TEXT,
  "author" TEXT,
  "category" TEXT,
  "tags" TEXT,
  "featured_image_url" TEXT,
  "publish_date" TEXT,
  "is_featured" INTEGER,
  "status" TEXT,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "daily_page_stats" (
  "id" TEXT NOT NULL,
  "date" TEXT NOT NULL,
  "page_path" TEXT NOT NULL,
  "page_title" TEXT,
  "views_count" INTEGER DEFAULT 0,
  "unique_visitors" INTEGER DEFAULT 0,
  "avg_duration_seconds" NUMERIC,
  "bounce_rate" NUMERIC,
  PRIMARY KEY ("id"),
  UNIQUE ("date", "page_path")
);

CREATE TABLE IF NOT EXISTS "experiences" (
  "id" TEXT NOT NULL,
  "created_at" TEXT,
  "updated_at" TEXT,
  "title" TEXT,
  "slug" TEXT,
  "category" TEXT,
  "season" TEXT,
  "type" TEXT,
  "short_description" TEXT,
  "description" TEXT,
  "duration" TEXT,
  "group_size" TEXT,
  "location" TEXT,
  "difficulty" TEXT,
  "price" TEXT,
  "inclusions" TEXT,
  "featured_image_url" TEXT,
  "is_featured" INTEGER,
  "status" TEXT,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "experience_images" (
  "id" TEXT NOT NULL,
  "created_at" TEXT,
  "experience_id" TEXT,
  "image_url" TEXT,
  "caption" TEXT,
  "is_featured" INTEGER,
  "order_index" INTEGER,
  PRIMARY KEY ("id"),
  FOREIGN KEY ("experience_id") REFERENCES "experiences" ("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "guests" (
  "id" TEXT NOT NULL,
  "created_at" TEXT,
  "updated_at" TEXT,
  "first_name" TEXT NOT NULL,
  "last_name" TEXT NOT NULL,
  "email" TEXT,
  "phone" TEXT,
  "address_line1" TEXT,
  "address_line2" TEXT,
  "city" TEXT,
  "province_state" TEXT,
  "postal_code" TEXT,
  "country" TEXT DEFAULT 'CA',
  "travel_type" TEXT,
  "desired_features" TEXT,
  "budget_range" TEXT,
  "preferred_location" TEXT,
  "is_vip" INTEGER DEFAULT 0,
  "vip_level" TEXT,
  "email_marketing_consent" INTEGER DEFAULT 0,
  "sms_marketing_consent" INTEGER DEFAULT 0,
  "notes" TEXT,
  "tags" TEXT,
  "repeat_guest" INTEGER DEFAULT 0,
  "guest_rating" INTEGER,
  "damage_history" INTEGER DEFAULT 0,
  "party_risk" TEXT,
  "source" TEXT,
  "source_details" TEXT,
  "is_active" INTEGER DEFAULT 1,
  "booked" INTEGER DEFAULT 0,
  "created_by" TEXT,
  "booking_channel" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("email"),
  FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS "locations" (
  "id" TEXT NOT NULL,
  "created_at" TEXT,
  "updated_at" TEXT,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "is_active" INTEGER DEFAULT 1,
  "display_order" INTEGER DEFAULT 0,
  "latitude" NUMERIC,
  "longitude" NUMERIC,
  "description" TEXT,
  "created_by" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("name"),
  UNIQUE ("slug"),
  FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS "owners" (
  "id" TEXT NOT NULL,
  "created_at" TEXT,
  "updated_at" TEXT,
  "first_name" TEXT NOT NULL,
  "last_name" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "phone" TEXT,
  "mailing_address" TEXT,
  "city" TEXT,
  "province_state" TEXT,
  "country" TEXT,
  "postal_code" TEXT,
  "company_name" TEXT,
  "tax_id" TEXT,
  "status" TEXT DEFAULT 'prospect',
  "listed_with_restnest" INTEGER DEFAULT 0,
  "date_added" TEXT,
  "last_contact_date" TEXT,
  "next_follow_up" TEXT,
  "payment_method" TEXT,
  "bank_account" TEXT,
  "routing_number" TEXT,
  "notes" TEXT,
  "created_by" TEXT,
  "pid" TEXT,
  "documents" TEXT DEFAULT '[]',
  "property_type" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("email"),
  FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS "page_views" (
  "id" TEXT NOT NULL,
  "page_path" TEXT NOT NULL,
  "page_title" TEXT,
  "entity_type" TEXT,
  "entity_id" TEXT,
  "session_id" TEXT,
  "visitor_id" TEXT,
  "referrer" TEXT,
  "user_agent" TEXT,
  "ip_address" TEXT,
  "country" TEXT,
  "city" TEXT,
  "viewed_at" TEXT,
  "duration_seconds" INTEGER,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "properties" (
  "id" TEXT NOT NULL,
  "created_at" TEXT,
  "updated_at" TEXT,
  "title" TEXT,
  "slug" TEXT,
  "location" TEXT,
  "price_per_night" INTEGER,
  "max_guests" INTEGER,
  "bedrooms" NUMERIC,
  "bathrooms" NUMERIC,
  "square_footage" INTEGER,
  "amenities" TEXT,
  "overview_content" TEXT,
  "bedrooms_content" TEXT,
  "pricing_content" TEXT,
  "featured_image_url" TEXT,
  "is_featured" INTEGER,
  "status" TEXT,
  "hidden" INTEGER,
  "price_type" TEXT,
  "display_order" INTEGER,
  "is_extraordinary" INTEGER,
  "hostaway_connected" INTEGER DEFAULT 0,
  "hostaway_listing_id" INTEGER,
  "maps_link" TEXT,
  "owner_name" TEXT,
  "owner_email" TEXT,
  "owner_phone" TEXT,
  "owner_documents" TEXT DEFAULT '[]',
  "street_address" TEXT,
  "city" TEXT,
  "state" TEXT,
  "postal_code" TEXT,
  "country" TEXT,
  "pid" TEXT,
  "image_category_config" TEXT NOT NULL DEFAULT '[]',
  "where_youll_sleep" TEXT NOT NULL DEFAULT '[]',
  "is_password_protected" INTEGER NOT NULL DEFAULT 0,
  "license_number" TEXT,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "owner_properties" (
  "id" TEXT NOT NULL,
  "created_at" TEXT,
  "updated_at" TEXT,
  "owner_id" TEXT NOT NULL,
  "property_id" TEXT NOT NULL,
  "ownership_type" TEXT DEFAULT 'owner',
  "ownership_percentage" NUMERIC,
  "commission_rate" NUMERIC,
  "ownership_start_date" TEXT,
  "ownership_end_date" TEXT,
  "is_active" INTEGER DEFAULT 1,
  PRIMARY KEY ("id"),
  UNIQUE ("owner_id", "property_id"),
  FOREIGN KEY ("owner_id") REFERENCES "owners" ("id") ON DELETE CASCADE,
  FOREIGN KEY ("property_id") REFERENCES "properties" ("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "property_access_attempts" (
  "identifier_hash" TEXT NOT NULL,
  "attempt_count" INTEGER NOT NULL DEFAULT 1,
  "window_started_at" TEXT NOT NULL,
  PRIMARY KEY ("identifier_hash")
);

CREATE TABLE IF NOT EXISTS "property_access_passwords" (
  "property_id" TEXT NOT NULL,
  "password_hash" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL,
  "updated_by" TEXT,
  PRIMARY KEY ("property_id"),
  FOREIGN KEY ("property_id") REFERENCES "properties" ("id") ON DELETE CASCADE,
  FOREIGN KEY ("updated_by") REFERENCES "users" ("id") ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS "property_access_sessions" (
  "token_hash" TEXT NOT NULL,
  "property_id" TEXT NOT NULL,
  "expires_at" TEXT NOT NULL,
  "created_at" TEXT NOT NULL,
  PRIMARY KEY ("token_hash"),
  FOREIGN KEY ("property_id") REFERENCES "properties" ("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "property_amenities" (
  "id" TEXT NOT NULL,
  "property_id" TEXT NOT NULL,
  "amenity_id" TEXT NOT NULL,
  "created_at" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("property_id", "amenity_id"),
  FOREIGN KEY ("amenity_id") REFERENCES "amenities" ("id") ON DELETE CASCADE,
  FOREIGN KEY ("property_id") REFERENCES "properties" ("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "property_images" (
  "id" TEXT NOT NULL,
  "created_at" TEXT,
  "property_id" TEXT,
  "image_url" TEXT,
  "caption" TEXT,
  "category" TEXT,
  "is_featured" INTEGER,
  "order_index" INTEGER,
  PRIMARY KEY ("id"),
  FOREIGN KEY ("property_id") REFERENCES "properties" ("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "seo_settings" (
  "id" TEXT NOT NULL,
  "created_at" TEXT,
  "updated_at" TEXT,
  "entity_type" TEXT,
  "entity_id" TEXT,
  "page_path" TEXT,
  "meta_title" TEXT,
  "meta_description" TEXT,
  "keywords" TEXT,
  "og_title" TEXT,
  "og_description" TEXT,
  "og_image_url" TEXT,
  "canonical_url" TEXT,
  "noindex" INTEGER DEFAULT 0,
  "nofollow" INTEGER DEFAULT 0,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "subscribers" (
  "id" TEXT NOT NULL,
  "created_at" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "source" TEXT DEFAULT 'website',
  "status" TEXT NOT NULL DEFAULT 'active',
  "metadata" TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY ("id"),
  UNIQUE ("email")
);

CREATE TABLE IF NOT EXISTS "tenants" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "domain" TEXT NOT NULL,
  "logo_url" TEXT,
  "logo_dark_url" TEXT,
  "favicon_url" TEXT,
  "primary_color" TEXT,
  "secondary_color" TEXT,
  "accent_color" TEXT,
  "email" TEXT,
  "phone" TEXT,
  "address" TEXT,
  "instagram_url" TEXT,
  "facebook_url" TEXT,
  "twitter_url" TEXT,
  "linkedin_url" TEXT,
  "meta_title" TEXT,
  "meta_description" TEXT,
  "og_image_url" TEXT,
  "is_active" INTEGER DEFAULT 1,
  "created_at" TEXT,
  "updated_at" TEXT,
  "theme" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("domain"),
  UNIQUE ("slug")
);

CREATE TABLE IF NOT EXISTS "inquiries" (
  "id" TEXT NOT NULL,
  "created_at" TEXT,
  "type" TEXT,
  "name" TEXT,
  "email" TEXT,
  "status" TEXT,
  "phone" TEXT,
  "check_in_date" TEXT,
  "check_out_date" TEXT,
  "guests" INTEGER,
  "property_id" TEXT,
  "subject" TEXT,
  "message" TEXT,
  "sms_sent" INTEGER DEFAULT 0,
  "sms_sent_at" TEXT,
  "twilio_message_sid" TEXT,
  "tenant_id" TEXT,
  "source_domain" TEXT,
  "guest_id" TEXT,
  PRIMARY KEY ("id"),
  FOREIGN KEY ("guest_id") REFERENCES "guests" ("id") ON DELETE SET NULL,
  FOREIGN KEY ("property_id") REFERENCES "properties" ("id") ON DELETE SET NULL,
  FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id")
);

CREATE TABLE IF NOT EXISTS "bookings" (
  "id" TEXT NOT NULL,
  "created_at" TEXT,
  "updated_at" TEXT,
  "guest_id" TEXT,
  "property_id" TEXT NOT NULL,
  "inquiry_id" TEXT,
  "check_in_date" TEXT NOT NULL,
  "check_out_date" TEXT NOT NULL,
  "nights" INTEGER,
  "guests_adults" INTEGER DEFAULT 2,
  "guests_children" INTEGER DEFAULT 0,
  "guests_pets" INTEGER DEFAULT 0,
  "base_price" NUMERIC,
  "nightly_rate" NUMERIC,
  "cleaning_fee" NUMERIC,
  "taxes" NUMERIC,
  "total_price" NUMERIC,
  "currency" TEXT DEFAULT 'CAD',
  "payment_status" TEXT DEFAULT 'pending',
  "payment_method" TEXT,
  "payment_date" TEXT,
  "deposit_amount" NUMERIC,
  "deposit_paid" INTEGER DEFAULT 0,
  "payout_amount" NUMERIC,
  "status" TEXT DEFAULT 'tentative',
  "confirmation_code" TEXT,
  "platform" TEXT,
  "is_cancelled" INTEGER DEFAULT 0,
  "cancellation_date" TEXT,
  "cancellation_reason" TEXT,
  "refund_amount" NUMERIC,
  "special_requests" TEXT,
  "reason_lost" TEXT,
  "actual_check_in" TEXT,
  "actual_check_out" TEXT,
  "guest_rating" INTEGER,
  "guest_review" TEXT,
  "created_by" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("confirmation_code"),
  FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE SET NULL,
  FOREIGN KEY ("guest_id") REFERENCES "guests" ("id") ON DELETE SET NULL,
  FOREIGN KEY ("inquiry_id") REFERENCES "inquiries" ("id") ON DELETE SET NULL,
  FOREIGN KEY ("property_id") REFERENCES "properties" ("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "guest_interests" (
  "id" TEXT NOT NULL,
  "created_at" TEXT,
  "updated_at" TEXT,
  "guest_id" TEXT NOT NULL,
  "desired_city" TEXT NOT NULL,
  "min_bedrooms" INTEGER DEFAULT 1,
  "desired_amenities" TEXT,
  "budget_range" TEXT,
  "date_range_start" TEXT,
  "date_range_end" TEXT,
  "flexible_dates" INTEGER DEFAULT 0,
  "num_guests" INTEGER DEFAULT 2,
  "num_children" INTEGER DEFAULT 0,
  "num_pets" INTEGER DEFAULT 0,
  "special_requirements" TEXT,
  "status" TEXT DEFAULT 'active',
  "fulfilled_by_property_id" TEXT,
  "fulfilled_date" TEXT,
  "inquiry_id" TEXT,
  "created_by" TEXT,
  PRIMARY KEY ("id"),
  FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE SET NULL,
  FOREIGN KEY ("guest_id") REFERENCES "guests" ("id") ON DELETE CASCADE,
  FOREIGN KEY ("inquiry_id") REFERENCES "inquiries" ("id") ON DELETE SET NULL,
  FOREIGN KEY ("fulfilled_by_property_id") REFERENCES "properties" ("id") ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS "property_tenants" (
  "id" TEXT NOT NULL,
  "property_id" TEXT,
  "tenant_id" TEXT,
  "custom_title" TEXT,
  "custom_description" TEXT,
  "is_featured" INTEGER DEFAULT 0,
  "display_order" INTEGER DEFAULT 0,
  "created_at" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("property_id", "tenant_id"),
  FOREIGN KEY ("property_id") REFERENCES "properties" ("id") ON DELETE CASCADE,
  FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "tenant_blog_posts" (
  "id" TEXT NOT NULL,
  "blog_post_id" TEXT,
  "tenant_id" TEXT,
  "is_featured" INTEGER DEFAULT 0,
  PRIMARY KEY ("id"),
  UNIQUE ("blog_post_id", "tenant_id"),
  FOREIGN KEY ("blog_post_id") REFERENCES "blog_posts" ("id") ON DELETE CASCADE,
  FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "tenant_content" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT,
  "page_key" TEXT NOT NULL,
  "section_key" TEXT NOT NULL,
  "title" TEXT,
  "subtitle" TEXT,
  "content" TEXT,
  "image_url" TEXT,
  "cta_text" TEXT,
  "cta_link" TEXT,
  "display_order" INTEGER DEFAULT 0,
  "is_visible" INTEGER DEFAULT 1,
  "created_at" TEXT,
  "updated_at" TEXT,
  "custom_css" TEXT,
  "html_content" TEXT,
  "is_visual_content" INTEGER DEFAULT 0,
  "component_type" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("tenant_id", "page_key", "section_key"),
  FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "tenant_experiences" (
  "id" TEXT NOT NULL,
  "experience_id" TEXT,
  "tenant_id" TEXT,
  "is_featured" INTEGER DEFAULT 0,
  "display_order" INTEGER DEFAULT 0,
  PRIMARY KEY ("id"),
  UNIQUE ("experience_id", "tenant_id"),
  FOREIGN KEY ("experience_id") REFERENCES "experiences" ("id") ON DELETE CASCADE,
  FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "tenant_footer_links" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT,
  "section" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "display_order" INTEGER DEFAULT 0,
  "is_external" INTEGER DEFAULT 0,
  "created_at" TEXT,
  PRIMARY KEY ("id"),
  FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "tenant_page_content" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "page_key" TEXT NOT NULL,
  "content" TEXT NOT NULL DEFAULT '{}',
  "created_at" TEXT,
  "updated_at" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("tenant_id", "page_key"),
  FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "tenant_testimonials" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT,
  "author_name" TEXT NOT NULL,
  "author_title" TEXT,
  "author_image_url" TEXT,
  "content" TEXT NOT NULL,
  "rating" INTEGER,
  "property_id" TEXT,
  "display_order" INTEGER DEFAULT 0,
  "is_visible" INTEGER DEFAULT 1,
  "created_at" TEXT,
  PRIMARY KEY ("id"),
  FOREIGN KEY ("property_id") REFERENCES "properties" ("id"),
  FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "idx_accounting_bookings_accounting_bookings_pkey" ON "accounting_bookings" (id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_accounting_expenses_accounting_expenses_invoice_id_key" ON "accounting_expenses" (invoice_id);
CREATE INDEX IF NOT EXISTS "idx_accounting_expenses_accounting_expenses_owner_id_idx" ON "accounting_expenses" (owner_id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_accounting_expenses_accounting_expenses_pkey" ON "accounting_expenses" (id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_accounting_houses_accounting_houses_pkey" ON "accounting_houses" (id);
CREATE INDEX IF NOT EXISTS "idx_accounting_invoices_accounting_invoices_group_id_idx" ON "accounting_invoices" (group_id) WHERE (group_id IS NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_accounting_invoices_accounting_invoices_pkey" ON "accounting_invoices" (id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_accounting_owners_accounting_owners_pkey" ON "accounting_owners" (id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_accounting_payouts_accounting_payouts_pkey" ON "accounting_payouts" (id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_activities_activities_pkey" ON "activities" (id);
CREATE INDEX IF NOT EXISTS "idx_activities_idx_activities_date" ON "activities" (created_at DESC);
CREATE INDEX IF NOT EXISTS "idx_activities_idx_activities_entity" ON "activities" (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS "idx_activities_idx_activities_followup" ON "activities" (is_follow_up_required, follow_up_date);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_admin_user_roles_admin_user_roles_pkey" ON "admin_user_roles" (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_amenities_amenities_name_key" ON "amenities" (name);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_amenities_amenities_pkey" ON "amenities" (id);
CREATE INDEX IF NOT EXISTS "idx_amenities_idx_amenities_category" ON "amenities" (category);
CREATE INDEX IF NOT EXISTS "idx_amenities_idx_amenities_is_active" ON "amenities" (is_active);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_blog_posts_blog_posts_pkey" ON "blog_posts" (id);
CREATE INDEX IF NOT EXISTS "idx_blog_posts_idx_blog_posts_created_at" ON "blog_posts" (created_at);
CREATE INDEX IF NOT EXISTS "idx_blog_posts_idx_blog_posts_updated_at" ON "blog_posts" (updated_at);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_bookings_bookings_confirmation_code_key" ON "bookings" (confirmation_code);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_bookings_bookings_pkey" ON "bookings" (id);
CREATE INDEX IF NOT EXISTS "idx_bookings_idx_bookings_dates" ON "bookings" (check_in_date, check_out_date);
CREATE INDEX IF NOT EXISTS "idx_bookings_idx_bookings_guest_id" ON "bookings" (guest_id);
CREATE INDEX IF NOT EXISTS "idx_bookings_idx_bookings_property_id" ON "bookings" (property_id);
CREATE INDEX IF NOT EXISTS "idx_bookings_idx_bookings_status" ON "bookings" (status);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_daily_page_stats_daily_page_stats_date_page_path_key" ON "daily_page_stats" (date, page_path);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_daily_page_stats_daily_page_stats_pkey" ON "daily_page_stats" (id);
CREATE INDEX IF NOT EXISTS "idx_daily_page_stats_idx_daily_stats_date" ON "daily_page_stats" (date);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_experience_images_experience_images_pkey" ON "experience_images" (id);
CREATE INDEX IF NOT EXISTS "idx_experience_images_idx_experience_images_created_at" ON "experience_images" (created_at);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_experiences_experiences_pkey" ON "experiences" (id);
CREATE INDEX IF NOT EXISTS "idx_experiences_idx_experiences_created_at" ON "experiences" (created_at);
CREATE INDEX IF NOT EXISTS "idx_experiences_idx_experiences_updated_at" ON "experiences" (updated_at);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_guest_interests_guest_interests_pkey" ON "guest_interests" (id);
CREATE INDEX IF NOT EXISTS "idx_guest_interests_idx_guest_interests_bedrooms" ON "guest_interests" (min_bedrooms);
CREATE INDEX IF NOT EXISTS "idx_guest_interests_idx_guest_interests_city" ON "guest_interests" (desired_city);
CREATE INDEX IF NOT EXISTS "idx_guest_interests_idx_guest_interests_status" ON "guest_interests" (status);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_guests_guests_email_key" ON "guests" (email);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_guests_guests_pkey" ON "guests" (id);
CREATE INDEX IF NOT EXISTS "idx_guests_idx_guests_booked" ON "guests" (booked);
CREATE INDEX IF NOT EXISTS "idx_guests_idx_guests_email" ON "guests" (email);
CREATE INDEX IF NOT EXISTS "idx_guests_idx_guests_phone" ON "guests" (phone);
CREATE INDEX IF NOT EXISTS "idx_inquiries_idx_inquiries_created_at" ON "inquiries" (created_at);
CREATE INDEX IF NOT EXISTS "idx_inquiries_idx_inquiries_tenant_id" ON "inquiries" (tenant_id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_inquiries_inquiries_pkey" ON "inquiries" (id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_locations_locations_name_key" ON "locations" (name);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_locations_locations_pkey" ON "locations" (id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_locations_locations_slug_key" ON "locations" (slug);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_owner_properties_owner_properties_owner_id_property_id_key" ON "owner_properties" (owner_id, property_id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_owner_properties_owner_properties_pkey" ON "owner_properties" (id);
CREATE INDEX IF NOT EXISTS "idx_owners_idx_owners_email" ON "owners" (email);
CREATE INDEX IF NOT EXISTS "idx_owners_idx_owners_listed" ON "owners" (listed_with_restnest);
CREATE INDEX IF NOT EXISTS "idx_owners_idx_owners_status" ON "owners" (status);
CREATE INDEX IF NOT EXISTS "idx_owners_owners_documents_gin_idx" ON "owners" (documents);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_owners_owners_email_key" ON "owners" (email);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_owners_owners_pkey" ON "owners" (id);
CREATE INDEX IF NOT EXISTS "idx_page_views_idx_page_views_date" ON "page_views" (viewed_at);
CREATE INDEX IF NOT EXISTS "idx_page_views_idx_page_views_entity" ON "page_views" (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS "idx_page_views_idx_page_views_path" ON "page_views" (page_path);
CREATE INDEX IF NOT EXISTS "idx_page_views_idx_page_views_session" ON "page_views" (session_id);
CREATE INDEX IF NOT EXISTS "idx_page_views_idx_page_views_visitor" ON "page_views" (visitor_id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_page_views_page_views_pkey" ON "page_views" (id);
CREATE INDEX IF NOT EXISTS "idx_properties_idx_properties_created_at" ON "properties" (created_at);
CREATE INDEX IF NOT EXISTS "idx_properties_idx_properties_updated_at" ON "properties" (updated_at);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_properties_properties_pkey" ON "properties" (id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_property_access_attempts_property_access_attempts_pkey" ON "property_access_attempts" (identifier_hash);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_property_access_passwords_property_access_passwords_pkey" ON "property_access_passwords" (property_id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_property_access_sessions_property_access_sessions_pkey" ON "property_access_sessions" (token_hash);
CREATE INDEX IF NOT EXISTS "idx_property_access_sessions_property_access_sessions_property_idx" ON "property_access_sessions" (property_id, expires_at);
CREATE INDEX IF NOT EXISTS "idx_property_amenities_idx_property_amenities_amenity_id" ON "property_amenities" (amenity_id);
CREATE INDEX IF NOT EXISTS "idx_property_amenities_idx_property_amenities_property_id" ON "property_amenities" (property_id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_property_amenities_property_amenities_pkey" ON "property_amenities" (id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_property_amenities_property_amenities_property_id_amenity_id_key" ON "property_amenities" (property_id, amenity_id);
CREATE INDEX IF NOT EXISTS "idx_property_images_idx_property_images_created_at" ON "property_images" (created_at);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_property_images_property_images_pkey" ON "property_images" (id);
CREATE INDEX IF NOT EXISTS "idx_property_tenants_idx_property_tenants_property_id" ON "property_tenants" (property_id);
CREATE INDEX IF NOT EXISTS "idx_property_tenants_idx_property_tenants_tenant_id" ON "property_tenants" (tenant_id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_property_tenants_property_tenants_pkey" ON "property_tenants" (id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_property_tenants_property_tenants_property_id_tenant_id_key" ON "property_tenants" (property_id, tenant_id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_seo_settings_seo_settings_pkey" ON "seo_settings" (id);
CREATE INDEX IF NOT EXISTS "idx_subscribers_idx_subscribers_email" ON "subscribers" (email);
CREATE INDEX IF NOT EXISTS "idx_subscribers_idx_subscribers_source" ON "subscribers" (source);
CREATE INDEX IF NOT EXISTS "idx_subscribers_idx_subscribers_status" ON "subscribers" (status);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_subscribers_subscribers_email_unique" ON "subscribers" (email);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_subscribers_subscribers_pkey" ON "subscribers" (id);
CREATE INDEX IF NOT EXISTS "idx_tenant_blog_posts_idx_tenant_blog_posts_blog_post_id" ON "tenant_blog_posts" (blog_post_id);
CREATE INDEX IF NOT EXISTS "idx_tenant_blog_posts_idx_tenant_blog_posts_tenant_id" ON "tenant_blog_posts" (tenant_id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_tenant_blog_posts_tenant_blog_posts_blog_post_id_tenant_id_key" ON "tenant_blog_posts" (blog_post_id, tenant_id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_tenant_blog_posts_tenant_blog_posts_pkey" ON "tenant_blog_posts" (id);
CREATE INDEX IF NOT EXISTS "idx_tenant_content_idx_tenant_content_page_key" ON "tenant_content" (page_key);
CREATE INDEX IF NOT EXISTS "idx_tenant_content_idx_tenant_content_tenant_id" ON "tenant_content" (tenant_id);
CREATE INDEX IF NOT EXISTS "idx_tenant_content_idx_tenant_content_visual" ON "tenant_content" (tenant_id, is_visual_content) WHERE (is_visual_content = true);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_tenant_content_tenant_content_pkey" ON "tenant_content" (id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_tenant_content_tenant_content_tenant_id_page_key_section_key_key" ON "tenant_content" (tenant_id, page_key, section_key);
CREATE INDEX IF NOT EXISTS "idx_tenant_experiences_idx_tenant_experiences_experience_id" ON "tenant_experiences" (experience_id);
CREATE INDEX IF NOT EXISTS "idx_tenant_experiences_idx_tenant_experiences_tenant_id" ON "tenant_experiences" (tenant_id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_tenant_experiences_tenant_experiences_experience_id_tenant_id_key" ON "tenant_experiences" (experience_id, tenant_id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_tenant_experiences_tenant_experiences_pkey" ON "tenant_experiences" (id);
CREATE INDEX IF NOT EXISTS "idx_tenant_footer_links_idx_tenant_footer_links_section" ON "tenant_footer_links" (section);
CREATE INDEX IF NOT EXISTS "idx_tenant_footer_links_idx_tenant_footer_links_tenant_id" ON "tenant_footer_links" (tenant_id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_tenant_footer_links_tenant_footer_links_pkey" ON "tenant_footer_links" (id);
CREATE INDEX IF NOT EXISTS "idx_tenant_page_content_idx_tenant_page_content_content" ON "tenant_page_content" (content);
CREATE INDEX IF NOT EXISTS "idx_tenant_page_content_idx_tenant_page_content_page_key" ON "tenant_page_content" (page_key);
CREATE INDEX IF NOT EXISTS "idx_tenant_page_content_idx_tenant_page_content_tenant_id" ON "tenant_page_content" (tenant_id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_tenant_page_content_tenant_page_content_pkey" ON "tenant_page_content" (id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_tenant_page_content_tenant_page_content_tenant_id_page_key_key" ON "tenant_page_content" (tenant_id, page_key);
CREATE INDEX IF NOT EXISTS "idx_tenant_testimonials_idx_tenant_testimonials_tenant_id" ON "tenant_testimonials" (tenant_id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_tenant_testimonials_tenant_testimonials_pkey" ON "tenant_testimonials" (id);
CREATE INDEX IF NOT EXISTS "idx_tenants_idx_tenants_domain" ON "tenants" (domain);
CREATE INDEX IF NOT EXISTS "idx_tenants_idx_tenants_is_active" ON "tenants" (is_active);
CREATE INDEX IF NOT EXISTS "idx_tenants_idx_tenants_slug" ON "tenants" (slug);
CREATE INDEX IF NOT EXISTS "idx_tenants_idx_tenants_theme" ON "tenants" (theme);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_tenants_tenants_domain_key" ON "tenants" (domain);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_tenants_tenants_pkey" ON "tenants" (id);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_tenants_tenants_slug_key" ON "tenants" (slug);
