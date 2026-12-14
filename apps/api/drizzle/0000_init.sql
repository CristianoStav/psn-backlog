CREATE TABLE "psn_credentials" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"access_token_enc" text NOT NULL,
	"access_expires_at" timestamp with time zone NOT NULL,
	"refresh_token_enc" text NOT NULL,
	"refresh_expires_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "story_overrides" (
	"np_communication_id" text PRIMARY KEY NOT NULL,
	"trophy_ids" integer[],
	"note" text
);
--> statement-breakpoint
CREATE TABLE "title_product_ids" (
	"np_title_id" text PRIMARY KEY NOT NULL,
	"title_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "title_trophies" (
	"title_id" uuid NOT NULL,
	"trophy_id" integer NOT NULL,
	"group_id" text DEFAULT 'default' NOT NULL,
	"name" text NOT NULL,
	"detail" text DEFAULT '' NOT NULL,
	"type" text NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"is_story" boolean DEFAULT false NOT NULL,
	CONSTRAINT "title_trophies_title_id_trophy_id_pk" PRIMARY KEY("title_id","trophy_id")
);
--> statement-breakpoint
CREATE TABLE "titles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"np_communication_id" text,
	"np_service_name" text,
	"trophy_set_version" text,
	"name" text NOT NULL,
	"normalized_name" text NOT NULL,
	"platform" text,
	"icon_url" text,
	"cover_url" text,
	"genres" text[] DEFAULT '{}'::text[] NOT NULL,
	"franchise" text,
	"igdb_id" integer,
	"time_to_beat_hours" integer,
	"trophies_fetched_at" timestamp with time zone,
	"igdb_fetched_at" timestamp with time zone,
	"story_rule" text
);
--> statement-breakpoint
CREATE TABLE "user_titles" (
	"user_id" uuid NOT NULL,
	"title_id" uuid NOT NULL,
	"earned_count" integer DEFAULT 0 NOT NULL,
	"defined_count" integer DEFAULT 0 NOT NULL,
	"progress" integer DEFAULT 0 NOT NULL,
	"platinum_earned" boolean DEFAULT false NOT NULL,
	"story_earned" boolean,
	"story_earned_trophy_id" integer,
	"last_trophy_at" timestamp with time zone,
	"trophies_checked_at" timestamp with time zone,
	"last_played_at" timestamp with time zone,
	"play_minutes" integer,
	"play_image_url" text,
	"owned" boolean DEFAULT false NOT NULL,
	"plus_claim" boolean DEFAULT false NOT NULL,
	"owned_image_url" text,
	"has_trophy_list" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'NUNCA_JOGADO' NOT NULL,
	"status_override" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_titles_user_id_title_id_pk" PRIMARY KEY("user_id","title_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"psn_account_id" text NOT NULL,
	"online_id" text NOT NULL,
	"avatar_url" text,
	"mode" text NOT NULL,
	"sync_state" text DEFAULT 'idle' NOT NULL,
	"sync_step" text,
	"sync_progress" integer DEFAULT 0 NOT NULL,
	"sync_total" integer DEFAULT 0 NOT NULL,
	"sync_error" text,
	"last_sync_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "psn_credentials" ADD CONSTRAINT "psn_credentials_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "title_product_ids" ADD CONSTRAINT "title_product_ids_title_id_titles_id_fk" FOREIGN KEY ("title_id") REFERENCES "public"."titles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "title_trophies" ADD CONSTRAINT "title_trophies_title_id_titles_id_fk" FOREIGN KEY ("title_id") REFERENCES "public"."titles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_titles" ADD CONSTRAINT "user_titles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_titles" ADD CONSTRAINT "user_titles_title_id_titles_id_fk" FOREIGN KEY ("title_id") REFERENCES "public"."titles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "titles_key_uq" ON "titles" USING btree ("key");--> statement-breakpoint
CREATE INDEX "titles_normalized_name_idx" ON "titles" USING btree ("normalized_name");--> statement-breakpoint
CREATE INDEX "user_titles_status_idx" ON "user_titles" USING btree ("user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "users_account_mode_uq" ON "users" USING btree ("psn_account_id","mode");