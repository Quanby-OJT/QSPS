CREATE TABLE "sync_operations" (
	"client_op_id" text PRIMARY KEY,
	"staff_id" text NOT NULL,
	"kind" text NOT NULL,
	"payload" jsonb NOT NULL,
	"captured_at" timestamp NOT NULL,
	"depends_on" text[] DEFAULT '{}'::text[] NOT NULL,
	"status" text NOT NULL,
	"conflict_reason" text,
	"result" jsonb
);
--> statement-breakpoint
CREATE INDEX "sync_operations_staff_status_idx" ON "sync_operations" ("staff_id","status","captured_at");--> statement-breakpoint
CREATE INDEX "sync_operations_captured_at_idx" ON "sync_operations" ("captured_at");--> statement-breakpoint
ALTER TABLE "sync_operations" ADD CONSTRAINT "sync_operations_staff_id_users_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "users"("id");