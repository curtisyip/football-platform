import { z } from "zod";
import { idSchema } from "./common.js";
import { deskFixtureSchema } from "./results.js";
import { warningSchema } from "./teams.js";

/** "HH:mm", 24-hour. */
export const clockTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a time such as 09:30.");

/** A notice's text (I2; decision 0015). */
export const noticeTextSchema = z
  .string()
  .trim()
  .min(1, "Write the notice, or leave it out.")
  .max(500, "Keep a notice to 500 characters.");

/**
 * Place a match (F1; decision 0014): a pitch and a local date and time in the tournament's
 * time zone, or null to take it off the schedule.
 */
export const matchPlacementInputSchema = z.object({
  placement: z
    .object({
      pitchId: idSchema,
      date: z.iso.date("Enter a date."),
      time: clockTimeSchema,
    })
    .nullable(),
  /** Publish this notice about the match with the change (I2). */
  notice: noticeTextSchema.optional(),
});
export type MatchPlacementInput = z.infer<typeof matchPlacementInputSchema>;

/** A fixture on the schedule: the desk's view of it, plus the fixtures it waits for. */
export const scheduleFixtureSchema = deskFixtureSchema.extend({
  /** Ids of the fixtures this one takes teams from (F2: playoff before its feeders). */
  feederIds: z.array(idSchema),
});
export type ScheduleFixture = z.infer<typeof scheduleFixtureSchema>;

export const scheduleConflictSchema = z.object({
  kind: z.enum(["team-clash", "pitch-clash", "rest-gap", "before-feeder"]),
  fixtureIds: z.array(idSchema),
  message: z.string(),
});
export type ScheduleConflictView = z.infer<typeof scheduleConflictSchema>;

/** The tournament's schedule (F1, F2, F4): pitches, every fixture of locked age groups, conflicts. */
export const scheduleViewSchema = z.object({
  tournament: z.object({
    id: idSchema,
    name: z.string(),
    timeZone: z.string(),
    startDate: z.iso.date(),
    endDate: z.iso.date(),
    matchMinutes: z.number().int(),
    minRestMinutes: z.number().int(),
  }),
  pitches: z.array(z.object({ id: idSchema, name: z.string(), venueName: z.string() })),
  /** Locked age groups, with how many of their fixtures are not placed yet (F4). */
  ageGroups: z.array(
    z.object({
      id: idSchema,
      name: z.string(),
      total: z.number().int(),
      unplaced: z.number().int(),
    }),
  ),
  fixtures: z.array(scheduleFixtureSchema),
  conflicts: z.array(scheduleConflictSchema),
});
export type ScheduleView = z.infer<typeof scheduleViewSchema>;

/** Response to placing a match: the schedule now, and the conflicts the match is in (F3). */
export const placementResultSchema = z.object({
  schedule: scheduleViewSchema,
  warnings: z.array(warningSchema),
});
export type PlacementResult = z.infer<typeof placementResultSchema>;

/** Postpone, cancel or reinstate a match, with an optional notice (I1, I2; decision 0015). */
export const matchStateInputSchema = z.object({ notice: noticeTextSchema.optional() });
export type MatchStateInput = z.infer<typeof matchStateInputSchema>;

/** A new notice: about one match, or the whole tournament without a fixture (I3). */
export const noticeInputSchema = z.object({
  text: noticeTextSchema,
  fixtureId: idSchema.nullable().optional(),
});
export type NoticeInput = z.infer<typeof noticeInputSchema>;

export const noticeSchema = z.object({
  id: idSchema,
  text: z.string(),
  /** null for a tournament-wide notice. */
  fixture: z.object({ id: idSchema, label: z.string() }).nullable(),
  createdAt: z.iso.datetime(),
  createdLocal: z.object({ date: z.iso.date(), time: z.string() }),
  cleared: z.boolean(),
});
export type Notice = z.infer<typeof noticeSchema>;

/** The tournament's notices, newest first. */
export const noticeListSchema = z.array(noticeSchema);
