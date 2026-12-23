import { z } from "zod";
import { emailSchema } from "./auth.js";
import { idSchema, isoDateSchema, nameSchema } from "./common.js";
import { teamStatusSchema } from "./teams.js";

/**
 * Team managers and players (A4, P1 to P4; decision 0018). Only these player fields are
 * kept (rule 11). The birth date and passport details are never public.
 */

const optionalDate = z
  .union([z.literal(""), z.null(), isoDateSchema])
  .optional()
  .transform((value) => value || null);

export const playerInputSchema = z.object({
  fullName: nameSchema(120),
  birthDate: isoDateSchema,
  shirtNumber: z
    .union([z.literal(""), z.null(), z.coerce.number("Enter a number.")])
    .optional()
    .transform((value) => (value === "" || value === undefined ? null : value))
    .pipe(
      z
        .number()
        .int("Enter a whole number.")
        .min(0, "Use 0 to 99.")
        .max(99, "Use 0 to 99.")
        .nullable(),
    ),
  passportNumber: z
    .string()
    .trim()
    .max(40, "Use at most 40 characters.")
    .refine((value) => !/\s/.test(value), "Leave out spaces.")
    .nullish()
    .transform((value) => (value ? value : null)),
  passportExpiry: optionalDate,
});
export type PlayerInput = z.input<typeof playerInputSchema>;
export type PlayerDetails = z.output<typeof playerInputSchema>;

/** Only the organiser marks a passport as checked (P2). */
export const passportCheckInputSchema = z.object({ checked: z.boolean() });
export type PassportCheckInput = z.infer<typeof passportCheckInputSchema>;

export const playerSchema = z.object({
  id: idSchema,
  fullName: z.string(),
  birthDate: isoDateSchema,
  shirtNumber: z.number().int().nullable(),
  passportNumber: z.string().nullable(),
  passportExpiry: isoDateSchema.nullable(),
  passportCheckedAt: z.iso.datetime().nullable(),
});
export type Player = z.infer<typeof playerSchema>;

export const squadWarningSchema = z.object({
  playerId: idSchema,
  code: z.enum(["no-passport", "passport-expires", "born-too-early"]),
  message: z.string(),
});
export type SquadWarning = z.infer<typeof squadWarningSchema>;

/** An account the organiser created in the app: a team manager or a referee (A4). */
export const accountInputSchema = z.object({ name: nameSchema(80), email: emailSchema });
export type AccountInput = z.infer<typeof accountInputSchema>;

export const linkedAccountSchema = z.object({
  id: idSchema,
  name: z.string(),
  email: z.string(),
  /** The organiser may make a new password: every access the account has is theirs (A4). */
  canResetPassword: z.boolean(),
});
export type LinkedAccount = z.infer<typeof linkedAccountSchema>;

/** One team's squad page, for its managers and the organiser. */
export const squadSchema = z.object({
  team: z.object({
    id: idSchema,
    name: z.string(),
    clubName: z.string(),
    status: teamStatusSchema,
    ageGroup: z.object({
      id: idSchema,
      name: z.string(),
      bornOnOrAfter: isoDateSchema.nullable(),
    }),
    tournament: z.object({
      id: idSchema,
      name: z.string(),
      startDate: isoDateSchema,
      endDate: isoDateSchema,
    }),
  }),
  access: z.enum(["organiser", "manager"]),
  /** By shirt number, then name. */
  players: z.array(playerSchema),
  /** Only for the organiser; empty for a manager. */
  managers: z.array(linkedAccountSchema),
  warnings: z.array(squadWarningSchema),
});
export type Squad = z.infer<typeof squadSchema>;

/** Adding an account: the password is shown once, and only for a new account (A4). */
export const accountResultSchema = z.object({ password: z.string().nullable() });
export type AccountResult = z.infer<typeof accountResultSchema>;

export const squadAccountResultSchema = accountResultSchema.extend({ squad: squadSchema });
export type SquadAccountResult = z.infer<typeof squadAccountResultSchema>;

export const newPasswordResultSchema = z.object({ password: z.string() });
export type NewPasswordResult = z.infer<typeof newPasswordResultSchema>;

/** A team manager's home page: their teams (decision 0018 §3). */
export const managedTeamSchema = z.object({
  id: idSchema,
  name: z.string(),
  clubName: z.string(),
  ageGroupName: z.string(),
  tournamentName: z.string(),
  playerCount: z.number().int(),
});
export const managedTeamListSchema = z.array(managedTeamSchema);
export type ManagedTeam = z.infer<typeof managedTeamSchema>;

/**
 * The organiser's squads overview for a tournament (P2, P3; decision 0018): every team's
 * player count, passport checks and warnings, so nobody has to open each team to find them.
 */
export const squadOverviewTeamSchema = z.object({
  id: idSchema,
  name: z.string(),
  clubName: z.string(),
  status: teamStatusSchema,
  players: z.number().int(),
  managers: z.number().int(),
  /** Players with a passport number the organiser has checked. */
  passportsChecked: z.number().int(),
  /** Players with a passport number not yet checked. */
  passportsToCheck: z.number().int(),
  warnings: z.array(squadWarningSchema),
});
export type SquadOverviewTeam = z.infer<typeof squadOverviewTeamSchema>;

export const squadOverviewSchema = z.object({
  tournament: z.object({ id: idSchema, name: z.string() }),
  ageGroups: z.array(
    z.object({
      id: idSchema,
      name: z.string(),
      bornOnOrAfter: isoDateSchema.nullable(),
      teams: z.array(squadOverviewTeamSchema),
    }),
  ),
});
export type SquadOverview = z.infer<typeof squadOverviewSchema>;
