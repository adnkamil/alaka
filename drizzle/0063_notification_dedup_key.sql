ALTER TABLE "notifications" ADD COLUMN "dedup_key" varchar;--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_dedup_key_unique" ON "notifications" USING btree ("dedup_key");