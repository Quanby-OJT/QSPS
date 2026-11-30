CREATE TABLE "import_batches" (
	"id" serial PRIMARY KEY,
	"entity" text NOT NULL,
	"mode" text DEFAULT 'dry-run' NOT NULL,
	"status" text DEFAULT 'validated' NOT NULL,
	"file_name" text NOT NULL,
	"file_format" text NOT NULL,
	"source_checksum" text NOT NULL,
	"source_count" integer DEFAULT 0 NOT NULL,
	"valid_count" integer DEFAULT 0 NOT NULL,
	"invalid_count" integer DEFAULT 0 NOT NULL,
	"duplicate_count" integer DEFAULT 0 NOT NULL,
	"imported_count" integer DEFAULT 0 NOT NULL,
	"skipped_count" integer DEFAULT 0 NOT NULL,
	"imported_checksum" text,
	"error" text,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"committed_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "import_rows" (
	"id" serial PRIMARY KEY,
	"batch_id" integer NOT NULL,
	"row_number" integer NOT NULL,
	"legacy_id" text,
	"raw" jsonb NOT NULL,
	"status" text NOT NULL,
	"error" text,
	"target_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "locations" ADD COLUMN "legacy_id" text;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "legacy_id" text;--> statement-breakpoint
ALTER TABLE "locations" ADD CONSTRAINT "locations_legacy_id_key" UNIQUE("legacy_id");--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_legacy_id_key" UNIQUE("legacy_id");--> statement-breakpoint
CREATE INDEX "import_batches_created_idx" ON "import_batches" ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "import_rows_batch_row_idx" ON "import_rows" ("batch_id","row_number");--> statement-breakpoint
CREATE INDEX "import_rows_batch_status_idx" ON "import_rows" ("batch_id","status");--> statement-breakpoint
ALTER TABLE "import_rows" ADD CONSTRAINT "import_rows_batch_id_import_batches_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "import_batches"("id") ON DELETE RESTRICT;