import { z } from "zod";

/** Tiebreakers after points (H1; decision 0006 §1). Must match @football/engine TIEBREAKERS. */
export const TIEBREAKER_IDS = [
  "h2h-points",
  "h2h-goal-difference",
  "h2h-goals-for",
  "goal-difference",
  "goals-for",
  "wins",
  "goals-against",
] as const;
export const tiebreakerSchema = z.enum(TIEBREAKER_IDS);
export type TiebreakerId = z.infer<typeof tiebreakerSchema>;

const pointsSchema = z.coerce
  .number("Enter a number.")
  .int("Enter a whole number.")
  .min(0, "Use 0 to 10 points.")
  .max(10, "Use 0 to 10 points.");

const poolPositionSchema = z.string().regex(/^[A-Z][1-9]$/, 'Use a pool and position, e.g. "A1".');
const quarterFinalsSchema = z.array(z.tuple([poolPositionSchema, poolPositionSchema])).length(4);

/**
 * Quarter-final pairings per bracket (E5; decision 0008 §2). Whether a map fits the
 * format is checked with the engine's seedingMapProblems.
 */
export const seedingMapSchema = z.object({ cup: quarterFinalsSchema, plate: quarterFinalsSchema });
export type SeedingMapInput = z.infer<typeof seedingMapSchema>;

/**
 * A tournament's rule set (B3): standings rules the engine applies (H1; decision 0006) and
 * the forfeit score (G3; decision 0007 §2) and the pool-to-bracket seeding map (E5).
 */
export const tournamentRulesSchema = z
  .object({
    points: z.object({ win: pointsSchema, draw: pointsSchema, loss: pointsSchema }),
    tiebreakers: z.array(tiebreakerSchema).min(1, "Choose at least one tiebreaker."),
    reapplyHeadToHead: z.boolean(),
    /** A level pool match goes to a shoot-out (decision 0011 §4). */
    shootOuts: z.object({
      enabled: z.boolean(),
      win: pointsSchema,
      loss: pointsSchema,
      winnerGoal: z.boolean(),
    }),
    forfeitGoals: z.coerce
      .number("Enter a number.")
      .int("Enter a whole number.")
      .min(1, "Use 1 to 20 goals.")
      .max(20, "Use 1 to 20 goals."),
    seeding: seedingMapSchema,
    /** Match length and minimum rest between a team's matches, in minutes (F2; decision 0014). */
    schedule: z.object({
      matchMinutes: z.coerce
        .number("Enter a number.")
        .int("Enter a whole number.")
        .min(5, "Use 5 to 180 minutes.")
        .max(180, "Use 5 to 180 minutes."),
      minRestMinutes: z.coerce
        .number("Enter a number.")
        .int("Enter a whole number.")
        .min(0, "Use 0 to 600 minutes.")
        .max(600, "Use 0 to 600 minutes."),
    }),
  })
  .refine((r) => r.points.win > r.points.draw, {
    message: "A win must be worth more than a draw.",
    path: ["points", "win"],
  })
  .refine((r) => r.points.draw >= r.points.loss, {
    message: "A draw must be worth at least as much as a loss.",
    path: ["points", "draw"],
  })
  .refine((r) => r.shootOuts.win > r.shootOuts.loss, {
    message: "A shoot-out win must be worth more than a shoot-out loss.",
    path: ["shootOuts", "win"],
  })
  .refine((r) => new Set(r.tiebreakers).size === r.tiebreakers.length, {
    message: "Each tiebreaker can be used once.",
    path: ["tiebreakers"],
  });
export type TournamentRulesInput = z.input<typeof tournamentRulesSchema>;
export type TournamentRulesValues = z.output<typeof tournamentRulesSchema>;

/** Default forfeit score: the other team wins 3-0 (G3 [CONFIRM]; decision 0007 §2). */
export const DEFAULT_FORFEIT_GOALS = 3;
