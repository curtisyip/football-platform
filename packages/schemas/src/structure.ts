import { z } from "zod";
import { idSchema } from "./common.js";

/**
 * A competition's structure (decision 0012): stages of round-robin groups and single
 * matches, each slot fed by the draw, a set team, a group position, or a match result.
 * Matches the engine's CompetitionStructure; the engine checks the rules between parts.
 */
const codeSchema = z
  .string()
  .trim()
  .regex(/^[A-Z0-9][A-Z0-9-]{0,29}$/, "Use capital letters, digits and dashes (up to 30).");
const labelSchema = z.string().trim().min(1).max(60);

export const slotSourceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("draw") }),
  z.object({ kind: z.literal("team"), teamId: idSchema }),
  z.object({
    kind: z.literal("position"),
    group: codeSchema,
    position: z.number().int().min(1).max(64),
  }),
  z.object({ kind: z.literal("winner"), match: codeSchema }),
  z.object({ kind: z.literal("loser"), match: codeSchema }),
]);
export type SlotSourceInput = z.infer<typeof slotSourceSchema>;

export const competitionStructureSchema = z.object({
  stages: z
    .array(
      z.object({
        code: codeSchema,
        name: labelSchema,
        groups: z.array(
          z.object({
            code: codeSchema,
            name: labelSchema,
            size: z.number().int().min(2).max(64),
            rounds: z.number().int().min(1).max(4),
            slots: z.array(slotSourceSchema).max(64),
          }),
        ),
        matches: z.array(
          z.object({
            code: codeSchema,
            label: labelSchema,
            home: slotSourceSchema,
            away: slotSourceSchema,
            drawAllowed: z.boolean(),
            section: labelSchema.optional(),
          }),
        ),
      }),
    )
    .min(1)
    .max(20),
  placings: z.array(
    z.object({ position: z.number().int().min(1).max(256), source: slotSourceSchema }),
  ),
});
export type CompetitionStructureInput = z.infer<typeof competitionStructureSchema>;
