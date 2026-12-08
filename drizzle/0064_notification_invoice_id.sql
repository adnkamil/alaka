ALTER TABLE "notifications" ADD COLUMN "invoice_id" uuid;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Isi notifikasi tagihan lama dari nomor tagihan di judulnya ("Tagihan INV-000015: ...").
UPDATE "notifications" AS n
SET "invoice_id" = i."id"
FROM "invoices" AS i
WHERE n."kind" = 'tagihan'
  AND n."invoice_id" IS NULL
  AND n."brand_id" = i."brand_id"
  AND substring(n."title" from 'INV-([0-9]+)')::bigint = i."number";
