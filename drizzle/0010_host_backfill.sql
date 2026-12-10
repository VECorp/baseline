-- Hosts and categories, part 2 of 3: fill in what already exists.
-- - The Sports and Esports categories, with League of Legends under Esports and
--   every other sport under Sports.
-- - Homecourt's official host, which runs every existing tournament.
-- - Tournaments canceled before this were all canceled by an admin.
-- The app adds the same baseline to a new database (ensureBaseline), so these
-- inserts skip anything that's already there.
INSERT INTO "categories" ("slug", "name", "sort_order") VALUES ('sports', 'Sports', 0), ('esports', 'Esports', 1)
ON CONFLICT DO NOTHING;--> statement-breakpoint
UPDATE "sports" SET "category_id" = (SELECT "id" FROM "categories" WHERE "slug" = 'esports')
WHERE "slug" = 'league-of-legends' AND "category_id" IS NULL;--> statement-breakpoint
UPDATE "sports" SET "category_id" = (SELECT "id" FROM "categories" WHERE "slug" = 'sports')
WHERE "category_id" IS NULL;--> statement-breakpoint
INSERT INTO "hosts" ("handle", "name", "official", "verified") VALUES ('homecourt', 'Homecourt', true, true)
ON CONFLICT DO NOTHING;--> statement-breakpoint
UPDATE "tournaments" SET "host_id" = (SELECT "id" FROM "hosts" WHERE "official")
WHERE "host_id" IS NULL;--> statement-breakpoint
UPDATE "tournaments" SET "cancel_kind" = 'admin'
WHERE "status" = 'canceled' AND "cancel_kind" IS NULL;
