CREATE TABLE "dashboard_layouts" (
	"id" serial PRIMARY KEY,
	"user_id" text,
	"role_id" integer,
	"components" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "dashboard_layouts_exactly_one_owner" CHECK (("user_id" is null) <> ("role_id" is null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "dashboard_layouts_user_id_idx" ON "dashboard_layouts" ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "dashboard_layouts_role_id_idx" ON "dashboard_layouts" ("role_id");--> statement-breakpoint
ALTER TABLE "dashboard_layouts" ADD CONSTRAINT "dashboard_layouts_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "dashboard_layouts" ADD CONSTRAINT "dashboard_layouts_role_id_roles_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE;