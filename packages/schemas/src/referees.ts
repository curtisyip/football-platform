import { z } from "zod";
import { idSchema } from "./common.js";
import { fixtureTeamSchema, matchStatusSchema, placementSchema } from "./results.js";
import { accountResultSchema, linkedAccountSchema } from "./squads.js";

/** Referees and their match appointments (R1 to R3; decision 0018 §6). */

export const refereeSchema = linkedAccountSchema.extend({ appointments: z.number().int() });
export type Referee = z.infer<typeof refereeSchema>;

/** A match as the referee screens show it. */
export const refereeMatchSchema = z.object({
  fixtureId: idSchema,
  ageGroupName: z.string(),
  label: z.string(),
  home: fixtureTeamSchema,
  away: fixtureTeamSchema,
  status: matchStatusSchema,
  matchDay: z.iso.date().nullable(),
  placement: placementSchema.nullable(),
});
export type RefereeMatch = z.infer<typeof refereeMatchSchema>;

export const refereeClashSchema = z.object({
  refereeId: idSchema,
  fixtureIds: z.tuple([idSchema, idSchema]),
  message: z.string(),
});
export type RefereeClash = z.infer<typeof refereeClashSchema>;

/** The organiser's referee page: referees, every match with its referee, and clashes. */
export const refereeBoardSchema = z.object({
  tournament: z.object({ id: idSchema, name: z.string() }),
  referees: z.array(refereeSchema),
  /** Placed matches in kick-off order, then the rest in age group order. */
  matches: z.array(refereeMatchSchema.extend({ refereeId: idSchema.nullable() })),
  warnings: z.array(refereeClashSchema),
});
export type RefereeBoard = z.infer<typeof refereeBoardSchema>;

export const refereeAccountResultSchema = accountResultSchema.extend({ board: refereeBoardSchema });
export type RefereeAccountResult = z.infer<typeof refereeAccountResultSchema>;

/** Appoint a referee to a match, or clear it with null (R2). */
export const appointInputSchema = z.object({ refereeId: idSchema.nullable() });
export type AppointInput = z.infer<typeof appointInputSchema>;

/** A referee's home page: their appointed matches in every tournament (R3). */
export const myMatchSchema = refereeMatchSchema.extend({
  tournament: z.object({ id: idSchema, name: z.string() }),
});
export const myMatchListSchema = z.array(myMatchSchema);
export type MyMatch = z.infer<typeof myMatchSchema>;

/**
 * A printable match sheet (R4, K1; decision 0018 §6): the match, its referee and both
 * squads by shirt number. Squads hold only what is public (names and shirt numbers).
 */
export const sheetPlayerSchema = z.object({
  shirtNumber: z.number().int().nullable(),
  fullName: z.string(),
});
const sheetTeamSchema = fixtureTeamSchema.extend({ squad: z.array(sheetPlayerSchema) });
export const matchSheetSchema = refereeMatchSchema.extend({
  tournament: z.object({ id: idSchema, name: z.string() }),
  ageGroupId: idSchema,
  /** A knockout match can be decided on penalties: the sheet has boxes for them. */
  knockout: z.boolean(),
  refereeName: z.string().nullable(),
  home: sheetTeamSchema,
  away: sheetTeamSchema,
});
export const matchSheetListSchema = z.array(matchSheetSchema);
export type MatchSheet = z.infer<typeof matchSheetSchema>;

/** Which sheets the organiser prints: all, one age group's, or one referee's. */
export const matchSheetQuerySchema = z.object({
  ageGroupId: idSchema.optional(),
  refereeId: idSchema.optional(),
});
export type MatchSheetQuery = z.infer<typeof matchSheetQuerySchema>;
