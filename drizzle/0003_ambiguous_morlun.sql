ALTER TYPE "public"."payment_method" ADD VALUE 'venmo';--> statement-breakpoint
ALTER TYPE "public"."payment_method" ADD VALUE 'cashapp';--> statement-breakpoint
ALTER TABLE "app_settings" ADD COLUMN "venmo_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app_settings" ADD COLUMN "venmo_handle" text;--> statement-breakpoint
ALTER TABLE "app_settings" ADD COLUMN "cashapp_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app_settings" ADD COLUMN "cashapp_handle" text;--> statement-breakpoint
ALTER TABLE "app_settings" ADD CONSTRAINT "app_settings_venmo_check" CHECK (not "app_settings"."venmo_enabled" or "app_settings"."venmo_handle" is not null);--> statement-breakpoint
ALTER TABLE "app_settings" ADD CONSTRAINT "app_settings_cashapp_check" CHECK (not "app_settings"."cashapp_enabled" or "app_settings"."cashapp_handle" is not null);