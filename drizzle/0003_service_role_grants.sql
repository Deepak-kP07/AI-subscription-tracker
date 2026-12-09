-- Ensure Supabase's service_role has full access to all tables & sequences created by Drizzle migrations.
grant usage on schema public to service_role;
--> statement-breakpoint
grant all privileges on all tables in schema public to service_role;
--> statement-breakpoint
grant all privileges on all sequences in schema public to service_role;
--> statement-breakpoint
alter default privileges in schema public grant all on tables to service_role;
--> statement-breakpoint
alter default privileges in schema public grant all on sequences to service_role;
