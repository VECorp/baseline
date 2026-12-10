CREATE TABLE "riot_profiles" (
	"user_id" text PRIMARY KEY NOT NULL,
	"riot_id" text NOT NULL,
	"puuid" text,
	"platform" text,
	"solo_tier" text,
	"solo_division" text,
	"solo_lp" integer,
	"solo_wins" integer,
	"solo_losses" integer,
	"top_champions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"ddragon_version" text,
	"synced_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "riot_profiles" ADD CONSTRAINT "riot_profiles_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;