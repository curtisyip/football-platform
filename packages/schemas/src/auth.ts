import { z } from "zod";

/** NIST SP 800-63B single-factor limits; no character-type rules (decision 0004 §1). */
export const PASSWORD_MIN_LENGTH = 15;
export const PASSWORD_MAX_LENGTH = 128;

/** Custom header every state-changing request carries (decision 0004 §4). */
export const CSRF_HEADER = "X-Requested-With";
export const CSRF_HEADER_VALUE = "football-app";

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email());

/** A new password, checked when an account is created or a password is set. */
export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters.`)
  .max(PASSWORD_MAX_LENGTH, `Use at most ${PASSWORD_MAX_LENGTH} characters.`);

/** POST /api/auth/sign-in. The password is not length-checked here: wrong is just wrong. */
export const signInRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});
export type SignInRequest = z.infer<typeof signInRequestSchema>;

export const userRoleSchema = z.enum(["ORGANISER", "DESK", "TEAM_MANAGER", "REFEREE"]);
export type UserRole = z.infer<typeof userRoleSchema>;

/** The signed-in user, from POST /api/auth/sign-in and GET /api/auth/me. */
export const currentUserSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  name: z.string(),
  role: userRoleSchema,
});
export type CurrentUser = z.infer<typeof currentUserSchema>;
