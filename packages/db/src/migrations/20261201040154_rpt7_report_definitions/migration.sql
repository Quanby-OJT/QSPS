CREATE TABLE "report_definitions" (
	"id" serial PRIMARY KEY,
	"service_category_id" integer NOT NULL,
	"name" text NOT NULL,
	"definition" jsonb NOT NULL,
	"created_by" text,
	"shared_role_id" integer,
	"is_starter" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "report_definitions_owner_chk" CHECK (("is_starter" and "created_by" is null and "shared_role_id" is null) or (not "is_starter" and "created_by" is not null))
);
--> statement-breakpoint
CREATE INDEX "report_definitions_owner_idx" ON "report_definitions" ("created_by");--> statement-breakpoint
CREATE INDEX "report_definitions_shared_role_idx" ON "report_definitions" ("shared_role_id");--> statement-breakpoint
CREATE UNIQUE INDEX "report_definitions_starter_category_uq" ON "report_definitions" ("service_category_id") WHERE "is_starter";--> statement-breakpoint
ALTER TABLE "report_definitions" ADD CONSTRAINT "report_definitions_z772EvVtZaKz_fkey" FOREIGN KEY ("service_category_id") REFERENCES "service_categories"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "report_definitions" ADD CONSTRAINT "report_definitions_created_by_users_id_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "report_definitions" ADD CONSTRAINT "report_definitions_shared_role_id_roles_id_fkey" FOREIGN KEY ("shared_role_id") REFERENCES "roles"("id") ON DELETE SET NULL;
--> statement-breakpoint
INSERT INTO "report_definitions" ("service_category_id", "name", "definition", "is_starter")
SELECT "id", 'Transactions for the period',
	'{"columns":["reference","bookedAt","location","service","itemStatus","itemFee","paymentChannel","receipt"],"filters":[],"groupBy":[],"measures":[]}'::jsonb,
	true
FROM "service_categories"
ON CONFLICT DO NOTHING;