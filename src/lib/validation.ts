import { z } from "zod";
import { ROLES } from "@/lib/roles";

export const PasswordSchema = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(200)
  .regex(/[A-Za-z]/, "Include at least one letter.")
  .regex(/[0-9]/, "Include at least one number.");

export const EmailSchema = z.string().trim().toLowerCase().email("Enter a valid email address.").max(254);

export const DisplayNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .max(80, "Keep the name under 80 characters.");

export const RoleSchema = z.enum(ROLES);

export const UuidSchema = z.string().uuid();

/** Empty form values become null. */
export const OptionalUuidSchema = z
  .string()
  .optional()
  .transform((v) => (v ? v : null))
  .pipe(z.string().uuid().nullable());

export const InviteSchema = z.object({
  email: EmailSchema,
  displayName: DisplayNameSchema,
  role: RoleSchema,
  cohortId: OptionalUuidSchema,
});

export const CohortSchema = z.object({
  label: z.string().trim().min(1, "Enter a cohort name.").max(80),
  startDate: z
    .string()
    .optional()
    .transform((v) => (v ? v : null))
    .pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date.").nullable()),
});

export const SetPasswordSchema = z
  .object({ password: PasswordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: "Passwords do not match.", path: ["confirm"] });
