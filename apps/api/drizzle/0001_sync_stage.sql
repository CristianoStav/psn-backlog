ALTER TABLE "users" ADD COLUMN "sync_stage" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "sync_lease_until" timestamp with time zone;