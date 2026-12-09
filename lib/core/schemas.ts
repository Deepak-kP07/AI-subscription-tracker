import { z } from "zod";

// Request bodies for member routes.

const memberName = z.string().trim().min(1, "Name is required").max(60);
const memberEmail = z
  .string()
  .trim()
  .toLowerCase()
  .transform((v) => (v === "" ? null : v))
  .pipe(z.email("Enter a valid email").nullable());

// Optional password: empty string is treated as omitted so forms can leave it blank to skip/keep.
const optionalPassword = z
  .string()
  .transform((v) => (v === "" ? undefined : v))
  .pipe(z.string().min(6, "Password must be at least 6 characters").max(128).optional());

export const memberCreateBody = z.object({
  name: memberName,
  email: memberEmail.optional(),
  password: optionalPassword,
  isAdmin: z.boolean().optional(),
  canTracker: z.boolean().optional(),
});

export const memberPatchBody = z.object({
  name: memberName.optional(),
  isActive: z.boolean().optional(),
  email: memberEmail.optional(),
  password: optionalPassword,
  clearPassword: z.boolean().optional(),
  isAdmin: z.boolean().optional(),
  canTracker: z.boolean().optional(),
});

export const passwordChangeBody = z.object({
  password: z.string().min(6, "Password must be at least 6 characters").max(128),
});
