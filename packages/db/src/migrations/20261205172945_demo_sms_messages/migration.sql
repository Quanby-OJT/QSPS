CREATE TABLE "demo_sms_messages" (
	"id" serial PRIMARY KEY,
	"recipient" text NOT NULL,
	"sender" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "demo_sms_messages_created_idx" ON "demo_sms_messages" ("created_at");