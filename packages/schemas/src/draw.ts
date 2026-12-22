import { z } from "zod";
import { idSchema } from "./common.js";

/** A team as shown on a fixture. */
export const fixtureSideSchema = z.object({ id: idSchema, name: z.string() });

/** Why a fixture needs the organiser's attention (decision 0005 §5). */
export const fixtureFlagSchema = z.enum(["withdrawn-team"]);

/** A pool fixture (E1). Scheduling and results are separate and arrive later. */
export const fixtureSchema = z.object({
  id: idSchema,
  stage: z.enum(["POOL"]),
  poolId: idSchema,
  round: z.number().int(),
  sequence: z.number().int(),
  label: z.string(),
  home: fixtureSideSchema,
  away: fixtureSideSchema,
  flags: z.array(fixtureFlagSchema),
});
export type Fixture = z.infer<typeof fixtureSchema>;

/** A pairing in a preview, before it exists. */
export const pairingPreviewSchema = z.object({
  label: z.string(),
  home: z.string(),
  away: z.string(),
});
export type PairingPreview = z.infer<typeof pairingPreviewSchema>;

/** What locking the draw would do (D4): blocks first, then warnings, then the fixtures. */
export const lockPreviewSchema = z.object({
  ready: z.boolean(),
  problems: z.array(z.string()),
  warnings: z.array(z.string()),
  fixtures: z.array(pairingPreviewSchema),
});
export type LockPreview = z.infer<typeof lockPreviewSchema>;

/** Swap two teams between pools after lock (D4; decision 0005 §3). */
export const swapInputSchema = z
  .object({ teamAId: idSchema, teamBId: idSchema })
  .refine((s) => s.teamAId !== s.teamBId, {
    message: "Choose two different teams.",
    path: ["teamBId"],
  });
export type SwapInput = z.infer<typeof swapInputSchema>;

/** What a swap would change, shown before the organiser confirms (D4). */
export const swapPreviewSchema = z.object({
  summary: z.string(),
  removed: z.array(pairingPreviewSchema),
  added: z.array(pairingPreviewSchema),
  /** Fixtures of the two pools that already have a time or a result (zero until Phases 4 and 7). */
  scheduledAffected: z.number().int(),
  resultsAffected: z.number().int(),
  warnings: z.array(z.string()),
});
export type SwapPreview = z.infer<typeof swapPreviewSchema>;

/**
 * Make the seeded draw (D2; decision 0013): the draw number and the placements the
 * organiser was shown. The API makes the draw again from the number and refuses it if the
 * result differs, so what is saved is what was previewed (rule 7).
 */
export const drawInputSchema = z.object({
  drawNumber: z
    .number()
    .int("The draw number must be a whole number.")
    .min(1, "The draw number must be from 1 to 999999.")
    .max(999_999, "The draw number must be from 1 to 999999."),
  placements: z
    .array(z.object({ teamId: idSchema, poolId: idSchema }))
    .min(1)
    .max(256),
});
export type DrawInput = z.infer<typeof drawInputSchema>;
