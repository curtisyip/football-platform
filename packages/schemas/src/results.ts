import { z } from "zod";
import { idSchema } from "./common.js";

const goalsSchema = z.coerce
  .number("Enter a number.")
  .int("Enter a whole number.")
  .min(0, "Goals cannot be negative.")
  .max(99, "That is a lot of goals: 99 at most.");

export const sideSchema = z.enum(["HOME", "AWAY"]);
export type Side = z.infer<typeof sideSchema>;

/** How a played knockout match was decided (G3; decision 0008 §4). */
export const deciderSchema = z.enum(["NORMAL", "EXTRA_TIME", "PENALTIES"]);
export type Decider = z.infer<typeof deciderSchema>;

/**
 * What the desk asks for: two scores, a forfeit, or clearing a wrong entry (G3, G4). In a
 * knockout, a score also says how the match was decided, with the shoot-out score for
 * penalties.
 */
export const resultChangeSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("score"),
    homeGoals: goalsSchema,
    awayGoals: goalsSchema,
    decidedBy: deciderSchema.optional(),
    homePenalties: goalsSchema.optional(),
    awayPenalties: goalsSchema.optional(),
  }),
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
  /**
   * Knockout matches the preview said this correction clears or whose kick-off it undoes
   * (E4; decision 0008 §5). The save is refused if it would touch any other.
   */
  confirmClears: z.array(idSchema).max(48).optional(),
});
export type ResultSaveInput = z.infer<typeof resultSaveInputSchema>;

export const resultPreviewInputSchema = z.object({ change: resultChangeSchema });
export type ResultPreviewInput = z.infer<typeof resultPreviewInputSchema>;

export const resultSchema = z.object({
  outcome: z.enum(["PLAYED", "FORFEIT"]),
  forfeitedBy: sideSchema.nullable(),
  homeGoals: z.number().int(),
  awayGoals: z.number().int(),
  /** Knockouts, and pool shoot-outs (decision 0011 §4); null otherwise and for a forfeit. */
  decidedBy: deciderSchema.nullable(),
  homePenalties: z.number().int().nullable(),
  awayPenalties: z.number().int().nullable(),
});
export type Result = z.infer<typeof resultSchema>;

/** Where a match stands (G3; decision 0007 §2). */
/** Postponed and cancelled are statuses too (I1; decision 0015); a result outranks them. */
export const matchStatusSchema = z.enum([
  "awaiting",
  "in-progress",
  "finished",
  "not-played",
  "postponed",
  "cancelled",
]);
export type MatchStatus = z.infer<typeof matchStatusSchema>;

const teamRefSchema = z.object({ id: idSchema, name: z.string() });

/**
 * A side of a fixture: a team, or in a bracket a placeholder not resolved yet (id null,
 * name the rule in words, e.g. "Winner Cup QF1"; decision 0008 §3).
 */
export const fixtureTeamSchema = z.object({ id: idSchema.nullable(), name: z.string() });
export type FixtureTeam = z.infer<typeof fixtureTeamSchema>;

export const stageSchema = z.enum(["POOL", "CUP", "PLATE"]);
export type Stage = z.infer<typeof stageSchema>;

/** A fixture as the desk sees it (G1). */
/** Where and when a match is played (F1; decision 0014), in the tournament's time zone. */
export const placementSchema = z.object({
  pitchId: idSchema,
  pitchName: z.string(),
  venueName: z.string(),
  startsAt: z.iso.datetime(),
  /** Local date (YYYY-MM-DD) and time (HH:mm). */
  date: z.iso.date(),
  time: z.string(),
});
export type Placement = z.infer<typeof placementSchema>;

const changeSlotSchema = z.object({ date: z.iso.date(), time: z.string(), pitchName: z.string() });

/** The latest change to a match (I4; decision 0015): old and new time and pitch, and when. */
export const matchChangeSchema = z.object({
  kind: z.enum(["RESCHEDULE", "POSTPONE", "CANCEL", "REINSTATE"]),
  before: changeSlotSchema.nullable(),
  after: changeSlotSchema.nullable(),
  at: z.iso.datetime(),
  /** When it changed, in the tournament's time zone. */
  atLocal: z.object({ date: z.iso.date(), time: z.string() }),
});
export type MatchChangeView = z.infer<typeof matchChangeSchema>;

export const deskFixtureSchema = z.object({
  id: idSchema,
  ageGroupId: idSchema,
  ageGroupName: z.string(),
  stage: stageSchema,
  /** Pool fixtures only. */
  poolName: z.string().nullable(),
  label: z.string(),
  sequence: z.number().int(),
  home: fixtureTeamSchema,
  away: fixtureTeamSchema,
  /** Knockouts: the winning side once the result stands. */
  winner: sideSchema.nullable(),
  status: matchStatusSchema,
  startedAt: z.iso.datetime().nullable(),
  /** The day it is played (YYYY-MM-DD), once the organiser gives one (decision 0012 §7). */
  matchDay: z.iso.date().nullable(),
  /** The pitch and kick-off, once the match is placed (F1; decision 0014). */
  placement: placementSchema.nullable(),
  /** The latest reschedule, postponement, cancellation or reinstatement, if any. */
  lastChange: matchChangeSchema.nullable(),
  /** Notices about this match on the public site, newest first (I3; decision 0015). */
  notices: z.array(
    z.object({
      text: z.string(),
      at: z.iso.datetime(),
      atLocal: z.object({ date: z.iso.date(), time: z.string() }),
    }),
  ),
  resultVersion: z.number().int(),
  result: resultSchema.nullable(),
  /**
   * "withdrawn-team": either team withdrew after the draw was locked. "result-for-other-teams":
   * a knockout result was entered for teams no longer in the fixture (decision 0008 §5).
   * "cancelled-unresolved": a cancelled knockout with no forfeit or walkover yet, so the
   * bracket waits on the organiser (I5; decision 0015).
   */
  flags: z.array(z.enum(["withdrawn-team", "result-for-other-teams", "cancelled-unresolved"])),
});
export type DeskFixture = z.infer<typeof deskFixtureSchema>;

export const deskViewSchema = z.object({
  tournament: z.object({
    id: idSchema,
    name: z.string(),
    forfeitGoals: z.number().int(),
    /** A level pool match goes to a shoot-out (decision 0011 §4). */
    poolShootOuts: z.boolean(),
  }),
  access: z.enum(["organiser", "desk"]),
  ageGroups: z.array(z.object({ id: idSchema, name: z.string() })),
  /** Every fixture of locked age groups, in age group then sequence order. */
  fixtures: z.array(deskFixtureSchema),
});
export type DeskView = z.infer<typeof deskViewSchema>;

export const resultSaveResponseSchema = z.object({
  fixture: deskFixtureSchema,
  /** Other matches this save changed: knockout results cleared, kick-offs undone. */
  cleared: z.array(deskFixtureSchema),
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

const clearedMatchSchema = z.object({
  fixtureId: idSchema,
  label: z.string(),
  /** The result that would be cleared, as "A 2-1 B"; null for a kick-off undone. */
  result: z.string().nullable(),
});

/** What a correction would change, shown before it is applied (G4, E3, E4). */
export const resultPreviewSchema = z.object({
  /** The pool whose standings change; null for a knockout match. */
  poolName: z.string().nullable(),
  /** That group's name as shown ("Pool A", "Cup group"); null for a knockout match. */
  groupName: z.string().nullable(),
  /** Pass this as expectedVersion when confirming. */
  currentVersion: z.number().int(),
  before: resultSchema.nullable(),
  after: resultSchema.nullable(),
  standingsChanges: z.array(
    z.object({ team: teamRefSchema, before: placeSchema, after: placeSchema }),
  ),
  completeBefore: z.boolean(),
  completeAfter: z.boolean(),
  /** Bracket sides that change, as team names or placeholders in words. */
  bracketChanges: z.array(z.object({ label: z.string(), before: z.string(), after: z.string() })),
  /**
   * Knockout matches already under way whose teams change: confirming clears their
   * results or undoes their kick-off (decision 0008 §5). Pass their ids as confirmClears.
   */
  clears: z.array(clearedMatchSchema),
});
export type ResultPreview = z.infer<typeof resultPreviewSchema>;

export const kickOffInputSchema = z.object({ started: z.boolean() });
export type KickOffInput = z.infer<typeof kickOffInputSchema>;

/** An age group's Cup and Plate (E2, E3) and final placings once known (decision 0008 §6). */
export const ageGroupBracketSchema = z.object({
  ageGroupId: idSchema,
  brackets: z.array(
    z.object({
      /** The block's slug: "cup", "plate", "final", "playoff-a" (decision 0012). */
      bracket: z.string(),
      name: z.string(),
      fixtures: z.array(deskFixtureSchema),
    }),
  ),
  placings: z.array(z.object({ position: z.number().int(), team: teamRefSchema.nullable() })),
});
export type AgeGroupBracket = z.infer<typeof ageGroupBracketSchema>;

/** The 409 body when a correction would clear knockout matches it was not confirmed for. */
export const bracketConflictSchema = z.object({
  message: z.string(),
  code: z.literal("bracket-changed"),
});
