CREATE TABLE "settlement_batches" (
	"id" serial PRIMARY KEY,
	"provider_code" text NOT NULL,
	"parser_code" text NOT NULL,
	"settlement_date" date NOT NULL,
	"file_name" text NOT NULL,
	"file_sha256" text NOT NULL,
	"line_count" integer NOT NULL,
	"settled_total_centavos" integer NOT NULL,
	"expected_total_centavos" integer NOT NULL,
	"matched_count" integer NOT NULL,
	"mismatch_count" integer NOT NULL,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"imported_by" text NOT NULL,
	"imported_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settlement_lines" (
	"id" serial PRIMARY KEY,
	"batch_id" integer NOT NULL,
	"line_number" integer,
	"provider_reference" text NOT NULL,
	"settled_amount_centavos" integer,
	"expected_amount_centavos" integer,
	"payment_id" integer,
	"channel_code" text,
	"status" text NOT NULL,
	"resolution" text,
	"resolution_note" text,
	"resolved_by" text,
	"resolved_at" timestamp,
	"is_simulated" boolean DEFAULT false NOT NULL,
	CONSTRAINT "settlement_lines_resolution_chk" CHECK (("resolution" is null and "resolved_by" is null and "resolved_at" is null) or ("resolution" is not null and "resolved_by" is not null and "resolved_at" is not null and "status" <> 'matched'))
);
--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "is_simulated" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "settlement_batches_provider_date_idx" ON "settlement_batches" ("provider_code","settlement_date");--> statement-breakpoint
CREATE UNIQUE INDEX "settlement_batches_file_uq" ON "settlement_batches" ("provider_code","settlement_date","file_sha256");--> statement-breakpoint
CREATE INDEX "settlement_lines_batch_idx" ON "settlement_lines" ("batch_id");--> statement-breakpoint
CREATE INDEX "settlement_lines_payment_idx" ON "settlement_lines" ("payment_id");--> statement-breakpoint
ALTER TABLE "settlement_batches" ADD CONSTRAINT "settlement_batches_imported_by_users_id_fkey" FOREIGN KEY ("imported_by") REFERENCES "users"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "settlement_lines" ADD CONSTRAINT "settlement_lines_batch_id_settlement_batches_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "settlement_batches"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "settlement_lines" ADD CONSTRAINT "settlement_lines_payment_id_payments_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "settlement_lines" ADD CONSTRAINT "settlement_lines_resolved_by_users_id_fkey" FOREIGN KEY ("resolved_by") REFERENCES "users"("id") ON DELETE RESTRICT;--> statement-breakpoint
-- RON-290: payments already taken through a simulator are flagged, with the same
-- rule as isSimulatedProviderCode (apps/backend payments/providers/payment-provider.ts).
UPDATE "payments" SET "is_simulated" = true WHERE "provider_code" = 'fake' OR "provider_code" LIKE 'demo-%';
