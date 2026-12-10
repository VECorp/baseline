-- Hosts and categories, part 3 of 3: now that 0010 filled them in, every sport
-- needs a category and every tournament a host, and a canceled tournament always
-- records who canceled it.
ALTER TABLE "sports" ALTER COLUMN "category_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "tournaments" ALTER COLUMN "host_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_cancel_kind_check" CHECK (("tournaments"."status" = 'canceled') = ("tournaments"."cancel_kind" is not null));