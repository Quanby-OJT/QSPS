ALTER TABLE "refund_requests" ADD COLUMN "decided_at" timestamp;--> statement-breakpoint
ALTER TABLE "refund_requests" ADD COLUMN "decision_note" text;--> statement-breakpoint
ALTER TABLE "refund_requests" ADD COLUMN "settlement_reference" text;--> statement-breakpoint
ALTER TABLE "refund_requests" ADD COLUMN "settled_by" text;--> statement-breakpoint
ALTER TABLE "refund_requests" ADD COLUMN "settled_at" timestamp;--> statement-breakpoint
ALTER TABLE "refund_requests" ADD CONSTRAINT "refund_requests_settled_by_users_id_fkey" FOREIGN KEY ("settled_by") REFERENCES "users"("id") ON DELETE RESTRICT;