import { z } from "zod";
import { idSchema } from "./common.js";
import { deskFixtureSchema } from "./results.js";
import { warningSchema } from "./teams.js";

/** "HH:mm", 24-hour. */
export const clockTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a time such as 09:30.");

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
