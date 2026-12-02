CREATE TABLE "cashier_sessions" (
	"id" serial PRIMARY KEY,
	"cashier_id" text NOT NULL,
	"opened_at" timestamp DEFAULT now() NOT NULL,
	"closed_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "sync_operations" ADD COLUMN "cashier_session_id" integer;--> statement-breakpoint
CREATE INDEX "cashier_sessions_cashier_opened_idx" ON "cashier_sessions" ("cashier_id","opened_at");--> statement-breakpoint
CREATE UNIQUE INDEX "cashier_sessions_one_open_per_cashier_uq" ON "cashier_sessions" ("cashier_id") WHERE "closed_at" IS NULL;--> statement-breakpoint
ALTER TABLE "cashier_sessions" ADD CONSTRAINT "cashier_sessions_cashier_id_users_id_fkey" FOREIGN KEY ("cashier_id") REFERENCES "users"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "sync_operations" ADD CONSTRAINT "sync_operations_cashier_session_id_cashier_sessions_id_fkey" FOREIGN KEY ("cashier_session_id") REFERENCES "cashier_sessions"("id") ON DELETE RESTRICT;