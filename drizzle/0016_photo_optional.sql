-- A face photo is optional now: a profile is complete with its basics and League of Legends
-- details. Profiles held back only by a missing photo (never uploaded, or removed by an admin)
-- are complete.
UPDATE "player_profiles" SET "completed_at" = now()
WHERE "completed_at" IS NULL
  AND "user_id" IN (SELECT "user_id" FROM "player_games");
