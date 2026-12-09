CREATE TYPE "public"."account_condition" AS ENUM('working', 'not_working');--> statement-breakpoint
CREATE TYPE "public"."billing_cycle" AS ENUM('monthly', 'annual');--> statement-breakpoint
CREATE TYPE "public"."currency_code" AS ENUM('USD', 'INR');--> statement-breakpoint
CREATE TYPE "public"."tool_name" AS ENUM('claude', 'cursor');--> statement-breakpoint
CREATE TABLE "client_errors" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "client_errors_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"member_id" uuid,
	"kind" text NOT NULL,
	"message" text NOT NULL,
	"stack" text,
	"url" text,
	"user_agent" text,
	"online" boolean,
	"happened_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "client_errors" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "member_profiles" (
	"member_id" uuid PRIMARY KEY NOT NULL,
	"google_avatar_url" text,
	"avatar" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "member_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"email" text,
	"is_admin" boolean DEFAULT false NOT NULL,
	"can_tracker" boolean DEFAULT true NOT NULL,
	CONSTRAINT "members_name_key" UNIQUE("name"),
	CONSTRAINT "members_email_lowercase" CHECK (("members"."email" IS NULL) OR ("members"."email" = lower(btrim("members"."email"))))
);
--> statement-breakpoint
ALTER TABLE "members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "account_members" (
	"account_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_report_at" timestamp with time zone,
	CONSTRAINT "account_members_pkey" PRIMARY KEY("account_id","member_id")
);
--> statement-breakpoint
ALTER TABLE "account_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "account_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"to_account_id" uuid NOT NULL,
	"from_account_id" uuid,
	"remove_from_old" boolean DEFAULT true NOT NULL,
	"mark_old_full" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_requests_status_check" CHECK ("account_requests"."status" = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'cancelled'::text]))
);
--> statement-breakpoint
ALTER TABLE "account_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subscription_id" uuid,
	"tool" "tool_name" NOT NULL,
	"email" text NOT NULL,
	"condition" "account_condition" DEFAULT 'working' NOT NULL,
	"reset_weekday" smallint,
	"reset_time" time,
	"usage_pct" smallint DEFAULT 0 NOT NULL,
	"usage_updated_at" timestamp with time zone,
	"usage_updated_by" uuid,
	"notes" text,
	"archived" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"usage_source" text DEFAULT 'manual' NOT NULL,
	"next_reset_at" timestamp with time zone,
	"last_report_at" timestamp with time zone,
	"session_pct" smallint,
	"session_resets_at" timestamp with time zone,
	CONSTRAINT "accounts_tool_email_key" UNIQUE("tool","email"),
	CONSTRAINT "accounts_reset_weekday_check" CHECK (("accounts"."reset_weekday" >= 0) AND ("accounts"."reset_weekday" <= 6)),
	CONSTRAINT "accounts_usage_pct_check" CHECK (("accounts"."usage_pct" >= 0) AND ("accounts"."usage_pct" <= 100)),
	CONSTRAINT "accounts_session_pct_check" CHECK (("accounts"."session_pct" >= 0) AND ("accounts"."session_pct" <= 100)),
	CONSTRAINT "accounts_usage_source_check" CHECK ("accounts"."usage_source" = ANY (ARRAY['manual'::text, 'auto'::text]))
);
--> statement-breakpoint
ALTER TABLE "accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "activity_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "activity_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"account_id" uuid,
	"member_id" uuid,
	"action" text NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "activity_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"unused_window_hours" integer DEFAULT 48 NOT NULL,
	"unused_max_pct" integer DEFAULT 20 NOT NULL,
	"near_limit_pct" integer DEFAULT 80 NOT NULL,
	"exhausted_pct" integer DEFAULT 95 NOT NULL,
	"stale_days" integer DEFAULT 3 NOT NULL,
	"renewal_warn_days" integer DEFAULT 7 NOT NULL,
	"auto_stale_hours" integer DEFAULT 24 NOT NULL,
	"auto_assign_hours" integer DEFAULT 24 NOT NULL,
	CONSTRAINT "settings_id_check" CHECK ("settings"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE "settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tool" "tool_name" NOT NULL,
	"plan_name" text NOT NULL,
	"cost" numeric(10, 2) DEFAULT 0 NOT NULL,
	"billing_cycle" "billing_cycle" DEFAULT 'monthly' NOT NULL,
	"renewal_date" date,
	"auto_renew" boolean DEFAULT false NOT NULL,
	"card_name" text,
	"pending_invoice" numeric(10, 2) DEFAULT 0 NOT NULL,
	"notes" text,
	"archived" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"currency" "currency_code" DEFAULT 'USD' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "usage_reporters" (
	"member_id" uuid PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_report_at" timestamp with time zone,
	"last_email" text,
	"last_account_id" uuid,
	"last_via" text
);
--> statement-breakpoint
ALTER TABLE "usage_reporters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "client_errors" ADD CONSTRAINT "client_errors_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_profiles" ADD CONSTRAINT "member_profiles_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_members" ADD CONSTRAINT "account_members_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_members" ADD CONSTRAINT "account_members_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_requests" ADD CONSTRAINT "account_requests_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_requests" ADD CONSTRAINT "account_requests_to_account_id_fkey" FOREIGN KEY ("to_account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_requests" ADD CONSTRAINT "account_requests_from_account_id_fkey" FOREIGN KEY ("from_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_requests" ADD CONSTRAINT "account_requests_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "public"."subscriptions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_usage_updated_by_fkey" FOREIGN KEY ("usage_updated_by") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_log" ADD CONSTRAINT "activity_log_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_log" ADD CONSTRAINT "activity_log_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_reporters" ADD CONSTRAINT "usage_reporters_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_reporters" ADD CONSTRAINT "usage_reporters_last_account_id_fkey" FOREIGN KEY ("last_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "client_errors_recent" ON "client_errors" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "members_email_key" ON "members" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "account_requests_one_pending" ON "account_requests" USING btree ("member_id","to_account_id") WHERE "account_requests"."status" = 'pending'::text;--> statement-breakpoint
CREATE INDEX "account_requests_status" ON "account_requests" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "activity_log_account_id_created_at_idx" ON "activity_log" USING btree ("account_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "activity_log_created_at_idx" ON "activity_log" USING btree ("created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE UNIQUE INDEX "usage_reporters_token_key" ON "usage_reporters" USING btree ("token");