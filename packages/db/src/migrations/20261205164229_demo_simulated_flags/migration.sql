ALTER TABLE "payments" ADD COLUMN "is_simulated" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- RON-290: payments already taken through a simulator are flagged, with the same
-- rule as isSimulatedProviderCode (apps/backend payments/providers/payment-provider.ts).
UPDATE "payments" SET "is_simulated" = true WHERE "provider_code" = 'fake' OR "provider_code" LIKE 'demo-%';
