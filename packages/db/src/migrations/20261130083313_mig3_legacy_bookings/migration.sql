CREATE TABLE "legacy_code_mappings" (
	"id" serial PRIMARY KEY,
	"kind" text NOT NULL,
	"legacy_code" text NOT NULL,
	"target_id" integer NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "source" text DEFAULT 'qsps' NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "legacy_id" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "legacy_id" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_legacy_id_key" UNIQUE("legacy_id");--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_legacy_id_key" UNIQUE("legacy_id");--> statement-breakpoint
CREATE UNIQUE INDEX "legacy_code_mappings_kind_code_uq" ON "legacy_code_mappings" ("kind","legacy_code");