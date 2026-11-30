ALTER TABLE "import_batches" ADD COLUMN "review_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "legacy_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_legacy_id_key" UNIQUE("legacy_id");