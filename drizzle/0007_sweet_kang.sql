CREATE TYPE "public"."play_request_status" AS ENUM('requested', 'accepted', 'declined', 'canceled');--> statement-breakpoint
CREATE TABLE "partner_listings" (
	"user_id" text PRIMARY KEY NOT NULL,
	"zip" text NOT NULL,
	"lat" real NOT NULL,
	"lng" real NOT NULL,
	"travel_miles" integer NOT NULL,
	"slots" text[] NOT NULL,
	"play_types" text[] NOT NULL,
	"note" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "play_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"from_user_id" text NOT NULL,
	"to_user_id" text NOT NULL,
	"when" text,
	"message" text,
	"status" "play_request_status" DEFAULT 'requested' NOT NULL,
	"responded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "partner_listings" ADD CONSTRAINT "partner_listings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "play_requests" ADD CONSTRAINT "play_requests_from_user_id_user_id_fk" FOREIGN KEY ("from_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "play_requests" ADD CONSTRAINT "play_requests_to_user_id_user_id_fk" FOREIGN KEY ("to_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "partner_listings_active_index" ON "partner_listings" USING btree ("active");--> statement-breakpoint
CREATE INDEX "play_requests_to_user_id_status_index" ON "play_requests" USING btree ("to_user_id","status");--> statement-breakpoint
CREATE INDEX "play_requests_from_user_id_status_index" ON "play_requests" USING btree ("from_user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "play_requests_open_pair_idx" ON "play_requests" USING btree ("from_user_id","to_user_id") WHERE "play_requests"."status" = 'requested';