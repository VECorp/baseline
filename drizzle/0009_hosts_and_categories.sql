-- Hosts and categories, part 1 of 3: new tables and columns. Every tournament
-- will belong to a host and every sport to a category; those columns start out
-- nullable so 0010 can fill them in, and 0011 makes them required.
CREATE TYPE "public"."report_reason" AS ENUM('didnt_happen', 'host_no_show', 'prize_not_delivered', 'other');--> statement-breakpoint
CREATE TYPE "public"."report_status" AS ENUM('open', 'dismissed', 'upheld');--> statement-breakpoint
CREATE TYPE "public"."strike_kind" AS ENUM('no_show', 'upheld_report');--> statement-breakpoint
CREATE TYPE "public"."host_role" AS ENUM('owner', 'cohost', 'scorekeeper');--> statement-breakpoint
CREATE TYPE "public"."host_status" AS ENUM('active', 'paused', 'suspended');--> statement-breakpoint
CREATE TYPE "public"."cancel_kind" AS ENUM('host', 'admin', 'no_show');--> statement-breakpoint
CREATE TYPE "public"."location_kind" AS ENUM('in_person', 'online');--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"previous_slugs" text[] DEFAULT '{}'::text[] NOT NULL,
	"name" text NOT NULL,
	"banner_url" text,
	"banner_key" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "host_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"host_id" uuid NOT NULL,
	"tournament_id" uuid NOT NULL,
	"invited_user_id" text NOT NULL,
	"sent_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "host_strikes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"host_id" uuid NOT NULL,
	"tournament_id" uuid NOT NULL,
	"kind" "strike_kind" NOT NULL,
	"note" text,
	"voided_at" timestamp with time zone,
	"voided_by" text,
	"void_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tournament_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tournament_id" uuid NOT NULL,
	"reporter_id" text NOT NULL,
	"reason" "report_reason" NOT NULL,
	"details" text,
	"status" "report_status" DEFAULT 'open' NOT NULL,
	"resolved_by" text,
	"resolved_at" timestamp with time zone,
	"resolution_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "host_follows" (
	"host_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "host_follows_host_id_user_id_pk" PRIMARY KEY("host_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "host_members" (
	"host_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"role" "host_role" NOT NULL,
	"accepted_at" timestamp with time zone,
	"invited_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "host_members_host_id_user_id_pk" PRIMARY KEY("host_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "hosts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"handle" text NOT NULL,
	"name" text NOT NULL,
	"bio" text,
	"avatar_url" text,
	"avatar_key" text,
	"banner_url" text,
	"banner_key" text,
	"verified" boolean DEFAULT false NOT NULL,
	"official" boolean DEFAULT false NOT NULL,
	"status" "host_status" DEFAULT 'active' NOT NULL,
	"status_reason" text,
	"status_changed_at" timestamp with time zone,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tournament_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tournament_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"label" text,
	CONSTRAINT "tournament_sessions_window_check" CHECK ("tournament_sessions"."ends_at" > "tournament_sessions"."starts_at")
);
--> statement-breakpoint
ALTER TABLE "app_settings" ADD COLUMN "hosting_open" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sports" ADD COLUMN "category_id" uuid;--> statement-breakpoint
ALTER TABLE "sports" ADD COLUMN "poster_url" text;--> statement-breakpoint
ALTER TABLE "sports" ADD COLUMN "poster_key" text;--> statement-breakpoint
ALTER TABLE "sports" ADD COLUMN "banner_url" text;--> statement-breakpoint
ALTER TABLE "sports" ADD COLUMN "banner_key" text;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "host_id" uuid;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "cover_url" text;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "cover_key" text;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "location_kind" "location_kind" DEFAULT 'in_person' NOT NULL;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "online_details" text;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "prize_note" text;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "featured_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "check_in_required" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "checked_in_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "checked_in_by" text;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "reschedule_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "cancel_kind" "cancel_kind";--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "canceled_by" text;--> statement-breakpoint
ALTER TABLE "host_invites" ADD CONSTRAINT "host_invites_host_id_hosts_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."hosts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "host_invites" ADD CONSTRAINT "host_invites_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "host_invites" ADD CONSTRAINT "host_invites_invited_user_id_user_id_fk" FOREIGN KEY ("invited_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "host_invites" ADD CONSTRAINT "host_invites_sent_by_user_id_fk" FOREIGN KEY ("sent_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "host_strikes" ADD CONSTRAINT "host_strikes_host_id_hosts_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."hosts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "host_strikes" ADD CONSTRAINT "host_strikes_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "host_strikes" ADD CONSTRAINT "host_strikes_voided_by_user_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tournament_reports" ADD CONSTRAINT "tournament_reports_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tournament_reports" ADD CONSTRAINT "tournament_reports_reporter_id_user_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tournament_reports" ADD CONSTRAINT "tournament_reports_resolved_by_user_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "host_follows" ADD CONSTRAINT "host_follows_host_id_hosts_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."hosts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "host_follows" ADD CONSTRAINT "host_follows_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "host_members" ADD CONSTRAINT "host_members_host_id_hosts_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."hosts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "host_members" ADD CONSTRAINT "host_members_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "host_members" ADD CONSTRAINT "host_members_invited_by_user_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hosts" ADD CONSTRAINT "hosts_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tournament_sessions" ADD CONSTRAINT "tournament_sessions_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "categories_slug_index" ON "categories" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "host_invites_tournament_id_invited_user_id_index" ON "host_invites" USING btree ("tournament_id","invited_user_id");--> statement-breakpoint
CREATE INDEX "host_invites_host_id_created_at_index" ON "host_invites" USING btree ("host_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "host_strikes_tournament_id_kind_index" ON "host_strikes" USING btree ("tournament_id","kind");--> statement-breakpoint
CREATE INDEX "host_strikes_host_id_created_at_index" ON "host_strikes" USING btree ("host_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "tournament_reports_tournament_id_reporter_id_index" ON "tournament_reports" USING btree ("tournament_id","reporter_id");--> statement-breakpoint
CREATE INDEX "tournament_reports_status_created_at_index" ON "tournament_reports" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "host_follows_user_id_index" ON "host_follows" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "host_members_user_id_index" ON "host_members" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "hosts_handle_idx" ON "hosts" USING btree (lower("handle"));--> statement-breakpoint
CREATE UNIQUE INDEX "hosts_official_idx" ON "hosts" USING btree ("official") WHERE "hosts"."official";--> statement-breakpoint
CREATE INDEX "tournament_sessions_tournament_id_starts_at_index" ON "tournament_sessions" USING btree ("tournament_id","starts_at");--> statement-breakpoint
ALTER TABLE "sports" ADD CONSTRAINT "sports_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_host_id_hosts_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."hosts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_checked_in_by_user_id_fk" FOREIGN KEY ("checked_in_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_canceled_by_user_id_fk" FOREIGN KEY ("canceled_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sports_category_id_index" ON "sports" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "tournaments_host_id_starts_at_index" ON "tournaments" USING btree ("host_id","starts_at");