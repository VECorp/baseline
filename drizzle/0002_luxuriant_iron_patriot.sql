CREATE TYPE "public"."tournament_tier" AS ENUM('futures', 'challenger', 'tour', 'masters');--> statement-breakpoint
-- Ratings are derived (old ones were Elo, on another scale): cleared here, and rebuilt by `pnpm db:seed` or the next result.
DELETE FROM "player_ratings";--> statement-breakpoint
ALTER TABLE "player_ratings" ADD COLUMN "deviation" real NOT NULL;--> statement-breakpoint
ALTER TABLE "player_ratings" ADD COLUMN "volatility" real NOT NULL;--> statement-breakpoint
ALTER TABLE "player_ratings" ADD COLUMN "wins" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_ratings" ADD COLUMN "losses" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_ratings" ADD COLUMN "last_played_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "tier" "tournament_tier";