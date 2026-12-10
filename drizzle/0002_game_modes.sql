CREATE TABLE "sport_mode_formats" (
	"mode_id" uuid NOT NULL,
	"format_id" uuid NOT NULL,
	CONSTRAINT "sport_mode_formats_mode_id_format_id_pk" PRIMARY KEY("mode_id","format_id")
);
--> statement-breakpoint
CREATE TABLE "sport_modes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sport_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "mode_id" uuid;--> statement-breakpoint
ALTER TABLE "sport_mode_formats" ADD CONSTRAINT "sport_mode_formats_mode_id_sport_modes_id_fk" FOREIGN KEY ("mode_id") REFERENCES "public"."sport_modes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sport_mode_formats" ADD CONSTRAINT "sport_mode_formats_format_id_sport_formats_id_fk" FOREIGN KEY ("format_id") REFERENCES "public"."sport_formats"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sport_modes" ADD CONSTRAINT "sport_modes_sport_id_sports_id_fk" FOREIGN KEY ("sport_id") REFERENCES "public"."sports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sport_mode_formats_format_id_index" ON "sport_mode_formats" USING btree ("format_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sport_modes_sport_name_idx" ON "sport_modes" USING btree ("sport_id",lower("name"));--> statement-breakpoint
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_mode_id_sport_modes_id_fk" FOREIGN KEY ("mode_id") REFERENCES "public"."sport_modes"("id") ON DELETE restrict ON UPDATE no action;