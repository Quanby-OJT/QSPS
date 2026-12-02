CREATE TABLE "collection_reports" (
	"id" serial PRIMARY KEY,
	"collector_id" text NOT NULL,
	"location_id" integer NOT NULL,
	"business_date" date NOT NULL,
	"status" text DEFAULT 'closed' NOT NULL,
	"receipt_count" integer NOT NULL,
	"cash_centavos" integer NOT NULL,
	"card_centavos" integer NOT NULL,
	"check_centavos" integer NOT NULL,
	"total_centavos" integer NOT NULL,
	"closed_at" timestamp NOT NULL,
	"verified_by" text,
	"verified_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deposits" (
	"id" serial PRIMARY KEY,
	"collection_report_id" integer NOT NULL,
	"bank" text NOT NULL,
	"deposited_on" date NOT NULL,
	"reference" text NOT NULL,
	"amount_centavos" integer NOT NULL,
	"slip_key" text NOT NULL,
	"recorded_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "collection_report_id" integer;--> statement-breakpoint
CREATE UNIQUE INDEX "collection_reports_collector_location_date_uq" ON "collection_reports" ("collector_id","location_id","business_date");--> statement-breakpoint
CREATE INDEX "collection_reports_location_date_idx" ON "collection_reports" ("location_id","business_date");--> statement-breakpoint
CREATE INDEX "deposits_collection_report_idx" ON "deposits" ("collection_report_id");--> statement-breakpoint
CREATE INDEX "payments_collected_by_idx" ON "payments" ("collected_by","collection_report_id");--> statement-breakpoint
ALTER TABLE "collection_reports" ADD CONSTRAINT "collection_reports_collector_id_users_id_fkey" FOREIGN KEY ("collector_id") REFERENCES "users"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "collection_reports" ADD CONSTRAINT "collection_reports_location_id_locations_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "collection_reports" ADD CONSTRAINT "collection_reports_verified_by_users_id_fkey" FOREIGN KEY ("verified_by") REFERENCES "users"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "deposits" ADD CONSTRAINT "deposits_collection_report_id_collection_reports_id_fkey" FOREIGN KEY ("collection_report_id") REFERENCES "collection_reports"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "deposits" ADD CONSTRAINT "deposits_recorded_by_users_id_fkey" FOREIGN KEY ("recorded_by") REFERENCES "users"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_collection_report_id_collection_reports_id_fkey" FOREIGN KEY ("collection_report_id") REFERENCES "collection_reports"("id") ON DELETE RESTRICT;