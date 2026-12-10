CREATE TABLE "sport_waivers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sport_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"body" text NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sport_waivers_version_check" CHECK ("sport_waivers"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "waiver_acceptances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"waiver_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"tournament_id" uuid NOT NULL,
	"registration_id" uuid,
	"guardian_name" text,
	"guardian_email" text,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text
);
--> statement-breakpoint
ALTER TABLE "sports" ADD COLUMN "waiver_id" uuid;--> statement-breakpoint
ALTER TABLE "sport_waivers" ADD CONSTRAINT "sport_waivers_sport_id_sports_id_fk" FOREIGN KEY ("sport_id") REFERENCES "public"."sports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sport_waivers" ADD CONSTRAINT "sport_waivers_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waiver_acceptances" ADD CONSTRAINT "waiver_acceptances_waiver_id_sport_waivers_id_fk" FOREIGN KEY ("waiver_id") REFERENCES "public"."sport_waivers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waiver_acceptances" ADD CONSTRAINT "waiver_acceptances_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waiver_acceptances" ADD CONSTRAINT "waiver_acceptances_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waiver_acceptances" ADD CONSTRAINT "waiver_acceptances_registration_id_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."registrations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sport_waivers_sport_id_version_index" ON "sport_waivers" USING btree ("sport_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "waiver_acceptances_registration_id_index" ON "waiver_acceptances" USING btree ("registration_id");--> statement-breakpoint
CREATE INDEX "waiver_acceptances_tournament_id_user_id_index" ON "waiver_acceptances" USING btree ("tournament_id","user_id");--> statement-breakpoint
ALTER TABLE "sports" ADD CONSTRAINT "sports_waiver_id_sport_waivers_id_fk" FOREIGN KEY ("waiver_id") REFERENCES "public"."sport_waivers"("id") ON DELETE set null ON UPDATE no action;