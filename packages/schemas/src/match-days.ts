import { z } from "zod";
import { idSchema } from "./common.js";

/**
 * Match days (decision 0012 §7): the day each match is played, for leagues over weeks.
 * A date only; times and pitches arrive with scheduling (Phase 9).
 */
export const matchDaySchema = z.iso.date("Enter a date.");

/** Sets (or, with null, clears) the match day of these fixtures of one age group. */
export const matchDayInputSchema = z.object({
  fixtureIds: z.array(idSchema).min(1, "Choose at least one match.").max(500),
  date: matchDaySchema.nullable(),
});
export type MatchDayInput = z.infer<typeof matchDayInputSchema>;

/**
 * The fixtures an organiser dates together: a round of a stage's groups, or a stage's (or
 * section's) single matches. `date` is set when every fixture has that day; `mixed` when
 * they differ.
 */
export const matchDaySlotSchema = z.object({
  key: z.string(),
  stage: z.string(),
  label: z.string(),
  fixtureIds: z.array(idSchema),
  date: matchDaySchema.nullable(),
  mixed: z.boolean(),
});
export type MatchDaySlot = z.infer<typeof matchDaySlotSchema>;
