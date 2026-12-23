import { z } from "zod";
import { idSchema } from "./common.js";
import { sideSchema } from "./results.js";

// Goal scorers (J13; decision 0019): recorded at the desk after a result, optional.

/** A squad player's goal, an own goal (counts for the other side), or a scorer not known. */
export const goalKindSchema = z.enum(["PLAYER", "OWN_GOAL", "UNKNOWN"]);
export type GoalKind = z.infer<typeof goalKindSchema>;

/** One goal: the side it counts for, and who scored it. */
export const goalSchema = z
  .object({
    side: sideSchema,
    kind: goalKindSchema,
    /** Set for PLAYER only: one of that side's squad. */
    playerId: idSchema.nullable().default(null),
  })
  .refine((g) => (g.kind === "PLAYER") === (g.playerId !== null), {
    message: "Choose a player for a player's goal, and none otherwise.",
    path: ["playerId"],
  });
export type Goal = z.output<typeof goalSchema>;

/** Replaces a match's scorers, in order. An empty list clears them. */
export const goalsInputSchema = z.object({ goals: z.array(goalSchema).max(99) });
export type GoalsInput = z.input<typeof goalsInputSchema>;

const goalsSideSchema = z.object({
  teamId: idSchema,
  name: z.string(),
  goals: z.number().int(),
  /** The squad: names and shirt numbers only (decision 0018). */
  players: z.array(
    z.object({ id: idSchema, fullName: z.string(), shirtNumber: z.number().int().nullable() }),
  ),
});

/** A match's scorers with both squads, for the desk. */
export const matchGoalsSchema = z.object({
  fixtureId: idSchema,
  label: z.string(),
  home: goalsSideSchema,
  away: goalsSideSchema,
  goals: z.array(
    z.object({
      side: sideSchema,
      kind: goalKindSchema,
      playerId: idSchema.nullable(),
    }),
  ),
});
export type MatchGoals = z.infer<typeof matchGoalsSchema>;
