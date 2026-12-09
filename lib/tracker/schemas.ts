import { z } from "zod";

// Request bodies. Shared by API routes (validation) and forms (types).

const id = z.uuid();
const nullableText = z
  .string()
  .trim()
  .max(2000)
  .nullish()
  .transform((v) => (v ? v : null));

export const toolSchema = z.enum(["claude", "cursor"]);
export const conditionSchema = z.enum(["working", "not_working"]);
export const billingCycleSchema = z.enum(["monthly", "annual"]);
export const currencySchema = z.enum(["USD", "INR"]);

export const timeOfDay = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, "Time must be HH:MM")
  .transform((v) => v.slice(0, 5));
export const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

// Who is making a change is never in a body: it comes from the signed-in session (lib/auth.ts).

export const usageBody = z.object({
  pct: z.int().min(0).max(100),
});

export const assignBody = z.object({
  memberIds: z.array(id).min(1).max(50),
});

export const reassignBody = z.object({
  fromAccountId: id.nullable(),
  toAccountId: id,
  memberId: id, // the member being moved (may be someone other than the actor)
  removeFromOld: z.boolean().default(true),
  markOldFull: z.boolean().default(false),
});

/** A member asking to be moved onto an account (an admin approves). */
export const accountRequestBody = z.object({
  toAccountId: id,
  fromAccountId: id.nullable().default(null),
  removeFromOld: z.boolean().default(true),
  markOldFull: z.boolean().default(false),
});
export const accountRequestDecisionBody = z.object({ action: z.enum(["approve", "reject", "cancel"]) });

const accountFields = {
  tool: toolSchema,
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")),
  subscriptionId: id.nullable(),
  condition: conditionSchema,
  resetWeekday: z.int().min(0).max(6).nullable(),
  resetTime: timeOfDay.nullable(),
  notes: nullableText,
};

const resetPairRefine = <T extends { resetWeekday?: number | null; resetTime?: string | null }>(v: T) =>
  (v.resetWeekday === undefined && v.resetTime === undefined) ||
  (v.resetWeekday == null) === (v.resetTime == null);
const resetPairMessage = { message: "Set both reset weekday and time, or neither", path: ["resetTime"] };

export const accountCreateBody = z.object(accountFields).refine(resetPairRefine, resetPairMessage);

export const accountPatchBody = z
  .object({
    ...z.object(accountFields).partial().shape,
    archived: z.boolean().optional(),
    hidden: z.boolean().optional(),
  })
  .refine(resetPairRefine, resetPairMessage);

const money = z.number().min(0).max(1_000_000);

const subscriptionFields = {
  tool: toolSchema,
  planName: z.string().trim().min(1, "Plan name is required").max(200),
  cost: money,
  currency: currencySchema,
  billingCycle: billingCycleSchema,
  renewalDate: dateOnly.nullable(),
  autoRenew: z.boolean(),
  cardName: nullableText,
  pendingInvoice: money,
  notes: nullableText,
};

export const subscriptionCreateBody = z.object(subscriptionFields);

export const subscriptionPatchBody = z.object({
  ...z.object(subscriptionFields).partial().shape,
  archived: z.boolean().optional(),
});

const pct = z.int().min(0).max(100);
export const settingsPatchBody = z.object({
  unused_window_hours: z.int().min(1).max(168).optional(),
  unused_max_pct: pct.optional(),
  near_limit_pct: pct.optional(),
  exhausted_pct: pct.optional(),
  stale_days: z.int().min(1).max(60).optional(),
  renewal_warn_days: z.int().min(0).max(90).optional(),
  auto_stale_hours: z.int().min(1).max(168).optional(),
  auto_assign_hours: z.int().min(0).max(720).optional(),
});

/**
 * What Claude Code's status line script sends (POST /api/tracker/usage-report). `resets_at` is Unix
 * seconds as Claude Code gives it; an ISO string is accepted too. It becomes an ISO string or null.
 */
/** Unix seconds or an ISO time → ISO, or null. */
const reportTime = z
  .union([z.number().int().positive(), z.iso.datetime({ offset: true }), z.null()])
  .optional()
  .transform((v) => (v == null ? null : new Date(typeof v === "number" ? v * 1000 : v).toISOString()));

export const usageReportBody = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  pct: z.number().min(0).max(100),
  resets_at: reportTime,
  /** Claude's 5-hour session limit and when that window ends. Older scripts send neither. */
  session_pct: z.number().min(0).max(100).nullish().transform((v) => (v == null ? null : Math.round(v))),
  session_resets_at: reportTime,
  /** statusline = Terminal mode (after each reply); job = background mode (every 5 minutes). Older scripts send nothing. */
  via: z.enum(["statusline", "job"]).nullish().transform((v) => v ?? null),
  /**
   * true: the account's all-models weekly % from Anthropic's usage endpoint (what claude.ai's usage page
   * shows). Missing/false: the % Claude Code handed its status line, which on some plans is one model's
   * weekly limit and can lag behind.
   */
  exact: z.boolean().nullish().transform((v) => v === true),
  /**
   * true: the email is the one Anthropic gives for the same login the numbers came from, so the numbers are
   * surely this account's. Missing/false: the email came from Claude Code's account file, which can name a
   * different account than the login it holds (seen on a PC whose file said sales@ while the login was claude2@).
   */
  email_checked: z.boolean().nullish().transform((v) => v === true),
});


export type AccountCreateInput = z.input<typeof accountCreateBody>;
export type AccountPatchInput = z.input<typeof accountPatchBody>;
export type SubscriptionCreateInput = z.input<typeof subscriptionCreateBody>;
export type SubscriptionPatchInput = z.input<typeof subscriptionPatchBody>;
export type SettingsPatchInput = z.input<typeof settingsPatchBody>;
