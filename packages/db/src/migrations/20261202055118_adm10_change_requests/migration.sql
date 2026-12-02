CREATE TABLE "change_requests" (
	"id" serial PRIMARY KEY,
	"type" text NOT NULL,
	"target_id" text NOT NULL,
	"target_label" text NOT NULL,
	"payload" jsonb NOT NULL,
	"old_value" jsonb NOT NULL,
	"new_value" jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"requested_by" text NOT NULL,
	"decided_by" text,
	"decided_at" timestamp,
	"rejection_reason" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "change_requests_decision_chk" CHECK (("status" = 'pending' and "decided_by" is null and "decided_at" is null) or ("status" <> 'pending' and "decided_by" is not null and "decided_at" is not null)),
	CONSTRAINT "change_requests_rejection_reason_chk" CHECK ("status" <> 'rejected' or "rejection_reason" is not null)
);
--> statement-breakpoint
CREATE INDEX "change_requests_status_created_idx" ON "change_requests" ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "change_requests_target_pending_uq" ON "change_requests" ("type","target_id") WHERE "status" = 'pending';--> statement-breakpoint
ALTER TABLE "change_requests" ADD CONSTRAINT "change_requests_requested_by_users_id_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "change_requests" ADD CONSTRAINT "change_requests_decided_by_users_id_fkey" FOREIGN KEY ("decided_by") REFERENCES "users"("id") ON DELETE RESTRICT;