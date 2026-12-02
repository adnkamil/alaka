DROP INDEX "partner_topups_pending_manual_unique";--> statement-breakpoint
ALTER TABLE "partner_topups" ADD COLUMN "snap_token" varchar;--> statement-breakpoint
ALTER TABLE "partner_topups" ADD COLUMN "payment_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "external_id" varchar;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "snap_token" varchar;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "payment_expires_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "partner_topups_pending_unique" ON "partner_topups" USING btree ("partner_id") WHERE status = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX "subscriptions_external_id_unique" ON "subscriptions" USING btree ("external_id");