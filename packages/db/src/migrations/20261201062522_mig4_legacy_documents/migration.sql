ALTER TABLE "documents" ADD COLUMN "legacy_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX "documents_legacy_id_uq" ON "documents" ("legacy_id");