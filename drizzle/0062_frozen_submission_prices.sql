CREATE TABLE "submission_prices" (
	"submission_id" uuid NOT NULL,
	"partner_variant_id" uuid NOT NULL,
	"partner_product_id" uuid NOT NULL,
	"size" varchar,
	"price" numeric(12, 2) NOT NULL,
	CONSTRAINT "submission_prices_submission_id_partner_variant_id_pk" PRIMARY KEY("submission_id","partner_variant_id")
);
--> statement-breakpoint
ALTER TABLE "event_submissions" ADD COLUMN "pricing_rules" jsonb;--> statement-breakpoint
ALTER TABLE "submission_prices" ADD CONSTRAINT "submission_prices_submission_id_event_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."event_submissions"("id") ON DELETE cascade ON UPDATE no action;