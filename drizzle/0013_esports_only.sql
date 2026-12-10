-- Nexus runs League of Legends tournaments only, all of them online.
-- 1. Everything that belonged to another sport goes: its tournaments (with their
--    registrations, payments, brackets and stats), players' details for it, and
--    the sport itself with its formats, modes, levels and waivers (waivers are gone
--    altogether: League of Legends never had one).
-- 2. League of Legends tournaments that had a venue keep it as their join details.
-- 3. Matchmaking keeps only rank and experience, and frozen tournament rules drop
--    what no longer exists (scoring modes, weight classes, safety rules).
-- 4. Players who no longer have League of Legends details finish their profile again.
-- 5. Homecourt's official host becomes Nexus.
DELETE FROM "registrations" WHERE "tournament_id" IN (SELECT t."id" FROM "tournaments" t JOIN "sports" s ON s."id" = t."sport_id" WHERE s."slug" <> 'league-of-legends');--> statement-breakpoint
DELETE FROM "refunds" WHERE "payment_id" IN (SELECT "id" FROM "payments" WHERE "tournament_id" IN (SELECT t."id" FROM "tournaments" t JOIN "sports" s ON s."id" = t."sport_id" WHERE s."slug" <> 'league-of-legends'));--> statement-breakpoint
DELETE FROM "payments" WHERE "tournament_id" IN (SELECT t."id" FROM "tournaments" t JOIN "sports" s ON s."id" = t."sport_id" WHERE s."slug" <> 'league-of-legends');--> statement-breakpoint
DELETE FROM "tournaments" WHERE "id" IN (SELECT t."id" FROM "tournaments" t JOIN "sports" s ON s."id" = t."sport_id" WHERE s."slug" <> 'league-of-legends');--> statement-breakpoint
DELETE FROM "player_sports" WHERE "sport_id" IN (SELECT "id" FROM "sports" WHERE "slug" <> 'league-of-legends');--> statement-breakpoint
DELETE FROM "waiver_acceptances";--> statement-breakpoint
DELETE FROM "sports" WHERE "slug" <> 'league-of-legends';--> statement-breakpoint
ALTER TABLE "tournaments" DROP CONSTRAINT IF EXISTS "tournaments_location_check";--> statement-breakpoint
UPDATE "tournaments" SET "online_details" = 'Played at ' || "venue_name" || coalesce(', ' || "address", '')
WHERE "online_details" IS NULL;--> statement-breakpoint
UPDATE "sports" SET "matchmaking" = jsonb_build_object('weights', jsonb_build_object(
  'skill', coalesce("matchmaking" #> '{weights,skill}', '5'::jsonb),
  'experience', coalesce("matchmaking" #> '{weights,experience}', '2'::jsonb)));--> statement-breakpoint
UPDATE "tournaments" SET "rules" = ("rules" - 'scoringMode' - 'usesWeightClasses' - 'safetyRules')
  || jsonb_build_object('matchmaking', jsonb_build_object('weights', jsonb_build_object(
    'skill', coalesce("rules" #> '{matchmaking,weights,skill}', '5'::jsonb),
    'experience', coalesce("rules" #> '{matchmaking,weights,experience}', '2'::jsonb))));--> statement-breakpoint
UPDATE "player_profiles" SET "completed_at" = NULL
WHERE "completed_at" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "player_sports" ps WHERE ps."user_id" = "player_profiles"."user_id");--> statement-breakpoint
UPDATE "hosts" SET "handle" = 'nexus', "name" = 'Nexus'
WHERE "official" AND "handle" = 'homecourt' AND NOT EXISTS (SELECT 1 FROM "hosts" WHERE lower("handle") = 'nexus');--> statement-breakpoint
ALTER TABLE "categories" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sport_waivers" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "weight_classes" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "waiver_acceptances" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "categories" CASCADE;--> statement-breakpoint
DROP TABLE "sport_waivers" CASCADE;--> statement-breakpoint
DROP TABLE "weight_classes" CASCADE;--> statement-breakpoint
DROP TABLE "waiver_acceptances" CASCADE;--> statement-breakpoint
ALTER TABLE "divisions" DROP CONSTRAINT IF EXISTS "divisions_weight_class_id_weight_classes_id_fk";
--> statement-breakpoint
ALTER TABLE "divisions" DROP CONSTRAINT IF EXISTS "divisions_unsafe_acknowledged_by_user_id_fk";
--> statement-breakpoint
ALTER TABLE "registrations" DROP CONSTRAINT IF EXISTS "registrations_waiver_acceptance_id_waiver_acceptances_id_fk";
--> statement-breakpoint
ALTER TABLE "sports" DROP CONSTRAINT IF EXISTS "sports_category_id_categories_id_fk";
--> statement-breakpoint
ALTER TABLE "sports" DROP CONSTRAINT IF EXISTS "sports_waiver_id_sport_waivers_id_fk";
--> statement-breakpoint
DROP INDEX "sports_category_id_index";--> statement-breakpoint
ALTER TABLE "tournaments" ALTER COLUMN "online_details" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "divisions" DROP COLUMN "weight_class_id";--> statement-breakpoint
ALTER TABLE "divisions" DROP COLUMN "unsafe_acknowledged_at";--> statement-breakpoint
ALTER TABLE "divisions" DROP COLUMN "unsafe_acknowledged_by";--> statement-breakpoint
ALTER TABLE "player_profiles" DROP COLUMN "height_in";--> statement-breakpoint
ALTER TABLE "player_profiles" DROP COLUMN "weight_lb";--> statement-breakpoint
ALTER TABLE "player_sports" DROP COLUMN "is_main";--> statement-breakpoint
ALTER TABLE "registrations" DROP COLUMN "weigh_in_lb";--> statement-breakpoint
ALTER TABLE "registrations" DROP COLUMN "waiver_acceptance_id";--> statement-breakpoint
ALTER TABLE "sports" DROP COLUMN "category_id";--> statement-breakpoint
ALTER TABLE "sports" DROP COLUMN "icon_key";--> statement-breakpoint
ALTER TABLE "sports" DROP COLUMN "poster_url";--> statement-breakpoint
ALTER TABLE "sports" DROP COLUMN "poster_key";--> statement-breakpoint
ALTER TABLE "sports" DROP COLUMN "banner_url";--> statement-breakpoint
ALTER TABLE "sports" DROP COLUMN "banner_key";--> statement-breakpoint
ALTER TABLE "sports" DROP COLUMN "active";--> statement-breakpoint
ALTER TABLE "sports" DROP COLUMN "scoring_mode";--> statement-breakpoint
ALTER TABLE "sports" DROP COLUMN "uses_weight_classes";--> statement-breakpoint
ALTER TABLE "sports" DROP COLUMN "safety_rules";--> statement-breakpoint
ALTER TABLE "sports" DROP COLUMN "default_weight_classes";--> statement-breakpoint
ALTER TABLE "sports" DROP COLUMN "sort_order";--> statement-breakpoint
ALTER TABLE "sports" DROP COLUMN "waiver_id";--> statement-breakpoint
ALTER TABLE "tournaments" DROP COLUMN "location_kind";--> statement-breakpoint
ALTER TABLE "tournaments" DROP COLUMN "venue_name";--> statement-breakpoint
ALTER TABLE "tournaments" DROP COLUMN "address";--> statement-breakpoint
DROP TYPE "public"."scoring_mode";--> statement-breakpoint
DROP TYPE "public"."location_kind";