ALTER TABLE "calendar_event" ADD COLUMN "discount_tiers" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "subtotal_amount" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "discount_amount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "discount_tier" jsonb;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_discount_nonneg" CHECK ("invoices"."discount_amount" >= 0);