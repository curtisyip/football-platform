import { z } from "zod";
import { idSchema } from "./common.js";
import { tiebreakerSchema } from "./rules.js";

const teamRefSchema = z.object({ id: idSchema, name: z.string() });

/** One row of a pool table (H1). Derived from results; never stored. */
export const standingsRowSchema = z.object({
  team: teamRefSchema,
  withdrawn: z.boolean(),
  position: z.number().int(),
  tied: z.boolean(),
  separatedBy: z.union([z.literal("points"), z.literal("manual"), tiebreakerSchema]).nullable(),
  played: z.number().int(),
  won: z.number().int(),
  drawn: z.number().int(),
  lost: z.number().int(),
  goalsFor: z.number().int(),
  goalsAgainst: z.number().int(),
  goalDifference: z.number().int(),
  points: z.number(),
});
export type StandingsRow = z.infer<typeof standingsRowSchema>;

export const poolStandingsSchema = z.object({
  poolId: idSchema,
  /** The group's code, e.g. "A", "CUP". */
  poolName: z.string(),
  /** The group's name as shown, e.g. "Pool A", "Cup group" (decision 0012). */
  groupName: z.string(),
  /** Every fixture has a result: positions are final (bar unresolved ties). */
  complete: z.boolean(),
  rows: z.array(standingsRowSchema),
  /** Teams level after every tiebreaker with no decision yet (H2). */
  unresolvedTies: z.array(z.array(teamRefSchema)),
});
export type PoolStandings = z.infer<typeof poolStandingsSchema>;

export const ageGroupStandingsSchema = z.object({
  ageGroupId: idSchema,
  pools: z.array(poolStandingsSchema),
});
export type AgeGroupStandings = z.infer<typeof ageGroupStandingsSchema>;

/** The organiser's order for a tie no rule could break (H2), best first. */
export const tieDecisionInputSchema = z.object({
  order: z
    .array(idSchema)
    .min(2, "A tie needs at least two teams.")
    .refine((ids) => new Set(ids).size === ids.length, "Each team once."),
});
export type TieDecisionInput = z.infer<typeof tieDecisionInputSchema>;
