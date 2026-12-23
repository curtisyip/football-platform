import { z } from "zod";
import { httpsLinkSchema } from "./tournaments.js";
import { ageGroupFormatSchema, poolSchema } from "./age-groups.js";
import { idSchema, nameSchema, optionalTextSchema } from "./common.js";
import { fixtureSchema } from "./draw.js";
import { matchDaySlotSchema } from "./match-days.js";
import { competitionStructureSchema } from "./structure.js";

/**
 * Add or edit a team (C2, C3). The club is given by name: an exact match (ignoring case
 * and spacing) reuses the organiser's club, otherwise a new club is created.
 * The contact is one adult; no player data is ever collected (C5, rule 11).
 */
export const teamInputSchema = z.object({
  name: nameSchema(80),
  clubName: nameSchema(80),
  seed: z
    .union([z.literal(""), z.null(), z.coerce.number("Enter a number.")])
    .optional()
    .transform((value) => (value === "" || value === undefined ? null : value))
    .pipe(z.number().int("Enter a whole number.").min(1, "Seeds start at 1.").max(99).nullable()),
  contactName: optionalTextSchema(80),
  contactEmail: z
    .string()
    .trim()
    .toLowerCase()
    .nullish()
    .transform((value) => (value ? value : null))
    .pipe(z.email("Enter a valid email address.").nullable()),
  contactPhone: optionalTextSchema(40),
});
export type TeamInput = z.input<typeof teamInputSchema>;
export type TeamDetails = z.output<typeof teamInputSchema>;

export const teamStatusSchema = z.enum(["CONFIRMED", "WITHDRAWN"]);
export type TeamStatus = z.infer<typeof teamStatusSchema>;

export const clubSchema = z.object({ id: idSchema, name: z.string() });
export type Club = z.infer<typeof clubSchema>;

export const teamSchema = z.object({
  id: idSchema,
  name: z.string(),
  club: clubSchema,
  status: teamStatusSchema,
  seed: z.number().int().nullable(),
  contactName: z.string().nullable(),
  contactEmail: z.string().nullable(),
  contactPhone: z.string().nullable(),
  /** The pool the team is placed in, if any (D6). */
  poolId: idSchema.nullable(),
  position: z.number().int().nullable(),
});
export type Team = z.infer<typeof teamSchema>;

/** One age group with its pools and teams: what the age group page shows. */
export const ageGroupDetailSchema = z.object({
  id: idSchema,
  name: z.string(),
  teamCap: z.number().int(),
  format: ageGroupFormatSchema,
  standingsPublic: z.boolean(),
  tournament: z.object({ id: idSchema, name: z.string() }),
  /** When the draw was locked (D4), or null while teams can still be placed freely. */
  drawLockedAt: z.iso.datetime().nullable(),
  pools: z.array(poolSchema),
  teams: z.array(teamSchema),
  /** Pool fixtures, in sequence order; empty until the draw is locked (E1). */
  fixtures: z.array(fixtureSchema),
  /**
   * How it is played (B2; decision 0012): the stored structure once locked or set by the
   * organiser, otherwise what the format gives for the pools as placed now.
   */
  structure: competitionStructureSchema,
  /** The organiser set the structure, rather than taking the format's. */
  customStructure: z.boolean(),
  /** Once locked: the rounds and matches to give match days (decision 0012 §7). */
  matchDays: z.array(matchDaySlotSchema),
});
export type AgeGroupDetail = z.infer<typeof ageGroupDetailSchema>;

/** A warning that never blocks a save (rule 6), e.g. a club name like an existing one. */
export const warningSchema = z.object({
  code: z.enum([
    "similar-club",
    "duplicate-seed",
    "same-club-in-pool",
    "withdrawn-after-lock",
    "outside-tournament-dates",
    // Schedule conflicts (F2; decision 0014).
    "team-clash",
    "pitch-clash",
    "rest-gap",
    "before-feeder",
    // A referee appointment whose match changed in an unlock and relock, or a swap (R2).
    "referee-appointment-dropped",
  ]),
  message: z.string(),
});
export type Warning = z.infer<typeof warningSchema>;

/** Response to a team or placement change: the updated age group plus any warnings. */
export const ageGroupChangeResultSchema = z.object({
  ageGroup: ageGroupDetailSchema,
  warnings: z.array(warningSchema),
});
export type AgeGroupChangeResult = z.infer<typeof ageGroupChangeResultSchema>;

/** The organiser's clubs, for suggestions when typing a club name, with each logo link. */
export const clubListSchema = z.array(
  clubSchema.extend({ teamCount: z.number().int(), logoUrl: z.string().nullable() }),
);

/** A club's logo: an https link to an image the club hosts, or blank for none (J12; decision 0019). */
export const clubLogoInputSchema = z.object({ logoUrl: httpsLinkSchema });
export type ClubLogoInput = z.output<typeof clubLogoInputSchema>;
export type ClubListItem = z.infer<typeof clubListSchema>[number];

/** Put a team in a pool, or take it out with null (D3, D6). */
export const placementInputSchema = z.object({ poolId: idSchema.nullable() });
export type PlacementInput = z.infer<typeof placementInputSchema>;
