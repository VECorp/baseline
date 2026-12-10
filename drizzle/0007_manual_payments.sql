-- Entry fees paid by hand: players send money by Zelle or PayPal (set up under
-- Admin > Settings) and an admin confirms it arrived. Paid entries an admin
-- recorded before this were all cash; comps move no money, so they have no method.
CREATE TYPE "public"."payment_method" AS ENUM('zelle', 'paypal', 'cash');--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "method" "payment_method";--> statement-breakpoint
UPDATE "payments" SET "method" = 'cash' WHERE "provider" = 'offline' AND "amount_cents" > 0;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "reference" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "sent_from" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "reviewed_by" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app_settings" ADD COLUMN "zelle_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app_settings" ADD COLUMN "zelle_recipient" text;--> statement-breakpoint
ALTER TABLE "app_settings" ADD COLUMN "zelle_name" text;--> statement-breakpoint
ALTER TABLE "app_settings" ADD COLUMN "paypal_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app_settings" ADD COLUMN "paypal_handle" text;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_reviewed_by_user_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payments_reference_index" ON "payments" USING btree ("reference");--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_method_check" CHECK (case when "payments"."provider" in ('manual', 'offline') then "payments"."status" not in ('succeeded', 'partially_refunded', 'refunded') or "payments"."amount_cents" = 0 or "payments"."method" is not null else "payments"."method" is null end);--> statement-breakpoint
ALTER TABLE "app_settings" ADD CONSTRAINT "app_settings_zelle_check" CHECK (not "app_settings"."zelle_enabled" or ("app_settings"."zelle_recipient" is not null and "app_settings"."zelle_name" is not null));--> statement-breakpoint
ALTER TABLE "app_settings" ADD CONSTRAINT "app_settings_paypal_check" CHECK (not "app_settings"."paypal_enabled" or "app_settings"."paypal_handle" is not null);