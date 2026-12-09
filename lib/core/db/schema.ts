// Database tables shared by the standalone tracker: members, credentials, avatars, and client error reports.
// Drizzle owns the schema: change a table here, then `npm run db:generate` writes the migration.
import { sql } from "drizzle-orm";
import { bigint, boolean, check, foreignKey, index, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull();

export const members = pgTable(
  "members",
  {
    id: uuid().defaultRandom().primaryKey(),
    name: text().notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: createdAt(),
    // Lower-cased sign-in email (used for both Google OAuth and Email/Password login).
    email: text(),
    isAdmin: boolean("is_admin").default(false).notNull(),
    canTracker: boolean("can_tracker").default(true).notNull(),
  },
  (t) => [
    unique("members_name_key").on(t.name),
    uniqueIndex("members_email_key").on(t.email),
    check("members_email_lowercase", sql`(${t.email} IS NULL) OR (${t.email} = lower(btrim(${t.email})))`),
  ],
).enableRLS();

/** Optional password credentials for manual email+password login (never returned in member queries). */
export const memberCredentials = pgTable(
  "member_credentials",
  {
    memberId: uuid("member_id").primaryKey(),
    passwordHash: text("password_hash").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  },
  (t) => [foreignKey({ name: "member_credentials_member_id_fkey", columns: [t.memberId], foreignColumns: [members.id] }).onDelete("cascade")],
).enableRLS();

export const memberProfiles = pgTable(
  "member_profiles",
  {
    memberId: uuid("member_id").primaryKey(),
    googleAvatarUrl: text("google_avatar_url"), // saved at each Google sign-in
    avatar: text(), // an uploaded picture (small data URL); wins over Google's
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  },
  (t) => [foreignKey({ name: "member_profiles_member_id_fkey", columns: [t.memberId], foreignColumns: [members.id] }).onDelete("cascade")],
).enableRLS();

/** Crashes on people's devices, so an admin can see what broke. */
export const clientErrors = pgTable(
  "client_errors",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    memberId: uuid("member_id"),
    kind: text().notNull(), // "crash" | "chunk"
    message: text().notNull(),
    stack: text(),
    url: text(),
    userAgent: text("user_agent"),
    online: boolean(),
    happenedAt: timestamp("happened_at", { withTimezone: true, mode: "string" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("client_errors_recent").on(t.createdAt.desc()),
    foreignKey({ name: "client_errors_member_id_fkey", columns: [t.memberId], foreignColumns: [members.id] }).onDelete("set null"),
  ],
).enableRLS();
