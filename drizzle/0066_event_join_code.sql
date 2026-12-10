CREATE TYPE "public"."event_join_request_status" AS ENUM('menunggu', 'disetujui', 'ditolak');--> statement-breakpoint
CREATE TABLE "event_join_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"calendar_event_id" uuid NOT NULL,
	"brand_id" uuid NOT NULL,
	"user_id" uuid,
	"message" text,
	"status" "event_join_request_status" DEFAULT 'menunggu' NOT NULL,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "calendar_event" ADD COLUMN "join_code" varchar;--> statement-breakpoint
ALTER TABLE "event_join_requests" ADD CONSTRAINT "event_join_requests_calendar_event_id_calendar_event_id_fk" FOREIGN KEY ("calendar_event_id") REFERENCES "public"."calendar_event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_join_requests" ADD CONSTRAINT "event_join_requests_brand_id_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."brands"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_join_requests" ADD CONSTRAINT "event_join_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "event_join_requests_event_brand_unique" ON "event_join_requests" USING btree ("calendar_event_id","brand_id");--> statement-breakpoint
CREATE INDEX "event_join_requests_event_status_idx" ON "event_join_requests" USING btree ("calendar_event_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "calendar_event_join_code_unique" ON "calendar_event" USING btree ("join_code");