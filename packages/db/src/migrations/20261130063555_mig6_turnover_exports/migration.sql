CREATE TABLE "turnover_exports" (
	"id" serial PRIMARY KEY,
	"status" text DEFAULT 'queued' NOT NULL,
	"requested_by" text NOT NULL,
	"storage_key" text UNIQUE,
	"size_bytes" integer,
	"checksum" text,
	"manifest" jsonb,
	"error" text,
	"expires_at" timestamp,
	"download_count" integer DEFAULT 0 NOT NULL,
	"last_downloaded_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"completed_at" timestamp
);
--> statement-breakpoint
CREATE INDEX "turnover_exports_status_idx" ON "turnover_exports" ("status","expires_at");