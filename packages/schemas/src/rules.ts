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

/** A tournament's standings rules (B3, H1). The engine applies them. */
export const standingsRulesSchema = z
  .object({
    points: z.object({ win: pointsSchema, draw: pointsSchema, loss: pointsSchema }),
    tiebreakers: z.array(tiebreakerSchema).min(1, "Choose at least one tiebreaker."),
    reapplyHeadToHead: z.boolean(),
  })
  .refine((r) => r.points.win > r.points.draw, {
    message: "A win must be worth more than a draw.",
    path: ["points", "win"],
  })
  .refine((r) => r.points.draw >= r.points.loss, {
    message: "A draw must be worth at least as much as a loss.",
    path: ["points", "draw"],
  })
  .refine((r) => new Set(r.tiebreakers).size === r.tiebreakers.length, {
    message: "Each tiebreaker can be used once.",
    path: ["tiebreakers"],
  });
export type StandingsRulesInput = z.input<typeof standingsRulesSchema>;
export type StandingsRulesValues = z.output<typeof standingsRulesSchema>;
