CREATE TABLE "live_scores" (
	"match_id" uuid PRIMARY KEY NOT NULL,
	"tournament_id" uuid NOT NULL,
	"entry_a_id" uuid NOT NULL,
	"entry_b_id" uuid NOT NULL,
	"format" jsonb NOT NULL,
	"first_server" text NOT NULL,
	"points" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	"started_by" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "umpire_id" text;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "scoring" text DEFAULT 'bo3_mtb' NOT NULL;--> statement-breakpoint
ALTER TABLE "live_scores" ADD CONSTRAINT "live_scores_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_scores" ADD CONSTRAINT "live_scores_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_scores" ADD CONSTRAINT "live_scores_started_by_user_id_fk" FOREIGN KEY ("started_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "live_scores_tournament_id_index" ON "live_scores" USING btree ("tournament_id");--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_umpire_id_user_id_fk" FOREIGN KEY ("umpire_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "matches_umpire_id_index" ON "matches" USING btree ("umpire_id");