-- Nexus is an esports platform, so what was a "sport" is now a "game": the game row
-- (League of Legends), its formats and modes, players' details for it, and every
-- sport_id column are renamed, with their indexes and constraints. Tournaments'
-- frozen rules call it gameName. Players also get a Riot ID, one player per Riot ID,
-- so hosts can invite them to lobbies.
ALTER TABLE "match_participants" RENAME COLUMN "sport_id" TO "game_id";
--> statement-breakpoint
ALTER INDEX "match_participants_user_id_sport_id_completed_at_index" RENAME TO "match_participants_user_id_game_id_completed_at_index";
--> statement-breakpoint
ALTER TABLE "match_participants" RENAME CONSTRAINT "match_participants_sport_id_sports_id_fk" TO "match_participants_game_id_games_id_fk";
--> statement-breakpoint
ALTER TABLE "player_ratings" RENAME COLUMN "sport_id" TO "game_id";
--> statement-breakpoint
ALTER TABLE "player_ratings" RENAME CONSTRAINT "player_ratings_sport_id_sports_id_fk" TO "player_ratings_game_id_games_id_fk";
--> statement-breakpoint
ALTER TABLE "player_ratings" RENAME CONSTRAINT "player_ratings_user_id_sport_id_pk" TO "player_ratings_user_id_game_id_pk";
--> statement-breakpoint
ALTER TABLE "player_sports" RENAME TO "player_games";
--> statement-breakpoint
ALTER TABLE "player_games" RENAME COLUMN "sport_id" TO "game_id";
--> statement-breakpoint
ALTER INDEX "player_sports_sport_id_index" RENAME TO "player_games_game_id_index";
--> statement-breakpoint
ALTER TABLE "player_games" RENAME CONSTRAINT "player_sports_user_id_user_id_fk" TO "player_games_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "player_games" RENAME CONSTRAINT "player_sports_sport_id_sports_id_fk" TO "player_games_game_id_games_id_fk";
--> statement-breakpoint
ALTER TABLE "player_games" RENAME CONSTRAINT "player_sports_skill_level_id_skill_levels_id_fk" TO "player_games_skill_level_id_skill_levels_id_fk";
--> statement-breakpoint
ALTER TABLE "player_games" RENAME CONSTRAINT "player_sports_user_id_sport_id_pk" TO "player_games_user_id_game_id_pk";
--> statement-breakpoint
ALTER TABLE "skill_levels" RENAME COLUMN "sport_id" TO "game_id";
--> statement-breakpoint
ALTER INDEX "skill_levels_sport_label_idx" RENAME TO "skill_levels_game_label_idx";
--> statement-breakpoint
ALTER TABLE "skill_levels" RENAME CONSTRAINT "skill_levels_sport_id_sports_id_fk" TO "skill_levels_game_id_games_id_fk";
--> statement-breakpoint
ALTER TABLE "sport_formats" RENAME TO "game_formats";
--> statement-breakpoint
ALTER TABLE "game_formats" RENAME COLUMN "sport_id" TO "game_id";
--> statement-breakpoint
ALTER INDEX "sport_formats_sport_name_idx" RENAME TO "game_formats_game_name_idx";
--> statement-breakpoint
ALTER TABLE "game_formats" RENAME CONSTRAINT "sport_formats_sport_id_sports_id_fk" TO "game_formats_game_id_games_id_fk";
--> statement-breakpoint
ALTER TABLE "game_formats" RENAME CONSTRAINT "sport_formats_team_size_check" TO "game_formats_team_size_check";
--> statement-breakpoint
ALTER INDEX "sport_formats_pkey" RENAME TO "game_formats_pkey";
--> statement-breakpoint
ALTER TABLE "sport_mode_formats" RENAME TO "game_mode_formats";
--> statement-breakpoint
ALTER INDEX "sport_mode_formats_format_id_index" RENAME TO "game_mode_formats_format_id_index";
--> statement-breakpoint
ALTER TABLE "game_mode_formats" RENAME CONSTRAINT "sport_mode_formats_mode_id_sport_modes_id_fk" TO "game_mode_formats_mode_id_game_modes_id_fk";
--> statement-breakpoint
ALTER TABLE "game_mode_formats" RENAME CONSTRAINT "sport_mode_formats_format_id_sport_formats_id_fk" TO "game_mode_formats_format_id_game_formats_id_fk";
--> statement-breakpoint
ALTER TABLE "game_mode_formats" RENAME CONSTRAINT "sport_mode_formats_mode_id_format_id_pk" TO "game_mode_formats_mode_id_format_id_pk";
--> statement-breakpoint
ALTER TABLE "sport_modes" RENAME TO "game_modes";
--> statement-breakpoint
ALTER TABLE "game_modes" RENAME COLUMN "sport_id" TO "game_id";
--> statement-breakpoint
ALTER INDEX "sport_modes_sport_name_idx" RENAME TO "game_modes_game_name_idx";
--> statement-breakpoint
ALTER TABLE "game_modes" RENAME CONSTRAINT "sport_modes_sport_id_sports_id_fk" TO "game_modes_game_id_games_id_fk";
--> statement-breakpoint
ALTER INDEX "sport_modes_pkey" RENAME TO "game_modes_pkey";
--> statement-breakpoint
ALTER TABLE "sports" RENAME TO "games";
--> statement-breakpoint
ALTER INDEX "sports_slug_index" RENAME TO "games_slug_index";
--> statement-breakpoint
ALTER INDEX "sports_name_lower_idx" RENAME TO "games_name_lower_idx";
--> statement-breakpoint
ALTER INDEX "sports_pkey" RENAME TO "games_pkey";
--> statement-breakpoint
ALTER TABLE "tournaments" RENAME COLUMN "sport_id" TO "game_id";
--> statement-breakpoint
ALTER INDEX "tournaments_sport_id_index" RENAME TO "tournaments_game_id_index";
--> statement-breakpoint
ALTER TABLE "tournaments" RENAME CONSTRAINT "tournaments_sport_id_sports_id_fk" TO "tournaments_game_id_games_id_fk";
--> statement-breakpoint
ALTER TABLE "tournaments" RENAME CONSTRAINT "tournaments_format_id_sport_formats_id_fk" TO "tournaments_format_id_game_formats_id_fk";
--> statement-breakpoint
ALTER TABLE "tournaments" RENAME CONSTRAINT "tournaments_mode_id_sport_modes_id_fk" TO "tournaments_mode_id_game_modes_id_fk";
--> statement-breakpoint
UPDATE "tournaments" SET "rules" = ("rules" - 'sportName') || jsonb_build_object('gameName', "rules" -> 'sportName')
WHERE "rules" ? 'sportName';--> statement-breakpoint
ALTER TABLE "player_games" ADD COLUMN "riot_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX "player_games_riot_id_idx" ON "player_games" USING btree (lower("riot_id"));
