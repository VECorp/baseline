-- Waivers move to sign-up: one agreement per player per waiver version, and each
-- registration points at the agreement that covers it. Existing agreements are
-- kept: each registration is linked to its player's earliest agreement to that
-- version, and later duplicates are removed.
ALTER TABLE "registrations" ADD COLUMN "waiver_acceptance_id" uuid;--> statement-breakpoint
ALTER TABLE "waiver_acceptances" ADD COLUMN "guardian_agreed_at" timestamp with time zone;--> statement-breakpoint
UPDATE "waiver_acceptances" SET "guardian_agreed_at" = "accepted_at" WHERE "guardian_name" IS NOT NULL;--> statement-breakpoint
WITH "keep" AS (
	SELECT DISTINCT ON ("user_id", "waiver_id") "id", "user_id", "waiver_id"
	FROM "waiver_acceptances"
	ORDER BY "user_id", "waiver_id", "accepted_at", "id"
)
UPDATE "registrations" AS "r"
SET "waiver_acceptance_id" = "keep"."id"
FROM "waiver_acceptances" AS "a"
JOIN "keep" ON "keep"."user_id" = "a"."user_id" AND "keep"."waiver_id" = "a"."waiver_id"
WHERE "a"."registration_id" = "r"."id";--> statement-breakpoint
DELETE FROM "waiver_acceptances" AS "a"
USING (
	SELECT DISTINCT ON ("user_id", "waiver_id") "id", "user_id", "waiver_id"
	FROM "waiver_acceptances"
	ORDER BY "user_id", "waiver_id", "accepted_at", "id"
) AS "keep"
WHERE "a"."user_id" = "keep"."user_id" AND "a"."waiver_id" = "keep"."waiver_id" AND "a"."id" <> "keep"."id";--> statement-breakpoint
ALTER TABLE "waiver_acceptances" DROP CONSTRAINT "waiver_acceptances_tournament_id_tournaments_id_fk";--> statement-breakpoint
ALTER TABLE "waiver_acceptances" DROP CONSTRAINT "waiver_acceptances_registration_id_registrations_id_fk";--> statement-breakpoint
DROP INDEX "waiver_acceptances_registration_id_index";--> statement-breakpoint
DROP INDEX "waiver_acceptances_tournament_id_user_id_index";--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_waiver_acceptance_id_waiver_acceptances_id_fk" FOREIGN KEY ("waiver_acceptance_id") REFERENCES "public"."waiver_acceptances"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "waiver_acceptances_user_id_waiver_id_index" ON "waiver_acceptances" USING btree ("user_id","waiver_id");--> statement-breakpoint
ALTER TABLE "waiver_acceptances" DROP COLUMN "tournament_id";--> statement-breakpoint
ALTER TABLE "waiver_acceptances" DROP COLUMN "registration_id";
