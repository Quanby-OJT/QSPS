CREATE TABLE "expedite_requests" (
	"booking_id" integer PRIMARY KEY,
	"service_id" integer NOT NULL,
	"location_id" integer NOT NULL,
	"requested_date" date NOT NULL,
	"reason" text NOT NULL,
	"travel_document_key" text,
	"travel_document_name" text,
	"form_template_id" integer,
	"form_answers" jsonb,
	"decided_by" text,
	"decided_at" timestamp,
	"rejection_reason" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "expedite_requests_location_idx" ON "expedite_requests" ("location_id");--> statement-breakpoint
CREATE INDEX "expedite_requests_service_idx" ON "expedite_requests" ("service_id");--> statement-breakpoint
ALTER TABLE "expedite_requests" ADD CONSTRAINT "expedite_requests_booking_id_bookings_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "expedite_requests" ADD CONSTRAINT "expedite_requests_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "expedite_requests" ADD CONSTRAINT "expedite_requests_location_id_locations_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "expedite_requests" ADD CONSTRAINT "expedite_requests_form_template_id_form_templates_id_fkey" FOREIGN KEY ("form_template_id") REFERENCES "form_templates"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "expedite_requests" ADD CONSTRAINT "expedite_requests_decided_by_users_id_fkey" FOREIGN KEY ("decided_by") REFERENCES "users"("id") ON DELETE RESTRICT;