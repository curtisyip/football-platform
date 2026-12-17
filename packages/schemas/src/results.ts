import { z } from "zod";
import { idSchema } from "./common.js";

const goalsSchema = z.coerce
  .number("Enter a number.")
  .int("Enter a whole number.")
  .min(0, "Goals cannot be negative.")
  .max(99, "That is a lot of goals: 99 at most.");

export const sideSchema = z.enum(["HOME", "AWAY"]);
export type Side = z.infer<typeof sideSchema>;

/** What the desk asks for: two scores, a forfeit, or clearing a wrong entry (G3, G4). */
export const resultChangeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("score"), homeGoals: goalsSchema, awayGoals: goalsSchema }),
  z.object({ kind: z.literal("forfeit"), forfeitedBy: sideSchema }),
  z.object({ kind: z.literal("clear") }),
]);
export type ResultChange = z.infer<typeof resultChangeSchema>;

/**
 * One save (G5; decision 0007 §3, §4): a key the browser keeps for retries, and the result
 * version the entry was based on.
 */
export const resultSaveInputSchema = z.object({
  saveKey: z.uuid(),
  expectedVersion: z.number().int().min(0),
  change: resultChangeSchema,
});
export type ResultSaveInput = z.infer<typeof resultSaveInputSchema>;

export const resultPreviewInputSchema = z.object({ change: resultChangeSchema });
export type ResultPreviewInput = z.infer<typeof resultPreviewInputSchema>;

export const resultSchema = z.object({
  outcome: z.enum(["PLAYED", "FORFEIT"]),
  forfeitedBy: sideSchema.nullable(),
  homeGoals: z.number().int(),
  awayGoals: z.number().int(),
});
export type Result = z.infer<typeof resultSchema>;

/** Where a match stands (G3; decision 0007 §2). */
export const matchStatusSchema = z.enum(["awaiting", "in-progress", "finished", "not-played"]);
export type MatchStatus = z.infer<typeof matchStatusSchema>;

const teamRefSchema = z.object({ id: idSchema, name: z.string() });

/** A fixture as the desk sees it (G1). */
export const deskFixtureSchema = z.object({
  id: idSchema,
  ageGroupId: idSchema,
  ageGroupName: z.string(),
  poolName: z.string(),
  label: z.string(),
  sequence: z.number().int(),
  home: teamRefSchema,
  away: teamRefSchema,
  status: matchStatusSchema,
  startedAt: z.iso.datetime().nullable(),
  resultVersion: z.number().int(),
  result: resultSchema.nullable(),
  /** "withdrawn-team" when either team withdrew after the draw was locked. */
  flags: z.array(z.enum(["withdrawn-team"])),
});
export type DeskFixture = z.infer<typeof deskFixtureSchema>;

export const deskViewSchema = z.object({
  tournament: z.object({ id: idSchema, name: z.string(), forfeitGoals: z.number().int() }),
  access: z.enum(["organiser", "desk"]),
  ageGroups: z.array(z.object({ id: idSchema, name: z.string() })),
  /** Every fixture of locked age groups, in age group then sequence order. */
  fixtures: z.array(deskFixtureSchema),
});
export type DeskView = z.infer<typeof deskViewSchema>;

export const resultSaveResponseSchema = z.object({
  fixture: deskFixtureSchema,
  /** True when this save key had already been applied: nothing changed this time. */
  replayed: z.boolean(),
});
export type ResultSaveResponse = z.infer<typeof resultSaveResponseSchema>;

/** The 409 body when the fixture moved on since the entry began (decision 0007 §4). */
export const resultConflictSchema = z.object({
  message: z.string(),
  code: z.literal("result-changed"),
  fixture: deskFixtureSchema,
});
export type ResultConflict = z.infer<typeof resultConflictSchema>;

const placeSchema = z.object({ position: z.number().int(), tied: z.boolean(), points: z.number() });

/** What a correction would change, shown before it is applied (G4). */
export const resultPreviewSchema = z.object({
  poolName: z.string(),
  /** Pass this as expectedVersion when confirming. */
  currentVersion: z.number().int(),
  before: resultSchema.nullable(),
  after: resultSchema.nullable(),
  standingsChanges: z.array(
    z.object({ team: teamRefSchema, before: placeSchema, after: placeSchema }),
  ),
  completeBefore: z.boolean(),
  completeAfter: z.boolean(),
});
export type ResultPreview = z.infer<typeof resultPreviewSchema>;

export const kickOffInputSchema = z.object({ started: z.boolean() });
export type KickOffInput = z.infer<typeof kickOffInputSchema>;
