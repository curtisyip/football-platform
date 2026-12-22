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

/**
 * A bulk change (I6; decision 0015): the matches kicking off on one day from `from` to
 * `to` (both included), shifted by N minutes (on one pitch, or all with pitchId null), or
 * moved from one pitch to another at the same times.
 */
export const bulkOperationSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("shift"),
    minutes: z
      .number()
      .int("Shift by whole minutes.")
      .min(-720, "Shift by at most 12 hours.")
      .max(720, "Shift by at most 12 hours.")
      .refine((n) => n !== 0, "Shift by at least a minute."),
    pitchId: idSchema.nullable(),
  }),
  z.object({
    kind: z.literal("move-pitch"),
    fromPitchId: idSchema,
    toPitchId: idSchema,
  }),
]);
export type BulkOperationInput = z.infer<typeof bulkOperationSchema>;

export const bulkInputSchema = z
  .object({
    date: z.iso.date(),
    from: clockTimeSchema,
    to: clockTimeSchema,
    operation: bulkOperationSchema,
  })
  .refine((b) => b.from <= b.to, { message: "The range ends before it starts.", path: ["to"] })
  .refine(
    (b) => b.operation.kind !== "move-pitch" || b.operation.fromPitchId !== b.operation.toPitchId,
    { message: "Choose a different pitch to move to.", path: ["operation"] },
  );
export type BulkInput = z.infer<typeof bulkInputSchema>;

/** Apply a previewed bulk change (I7, I8): the previewed matches, and one notice. */
export const bulkApplySchema = z.object({
  change: bulkInputSchema,
  /** The preview's token: the change is refused if the matches or their slots differ. */
  token: z.string().min(1).max(100),
  notice: noticeTextSchema.optional(),
});
export type BulkApply = z.infer<typeof bulkApplySchema>;

const slotSchema = z.object({ date: z.iso.date(), time: z.string(), pitchName: z.string() });

/** What a bulk change does (I7): matches, old and new slots, skipped ones, new conflicts. */
export const bulkPreviewSchema = z.object({
  moves: z.array(
    z.object({
      fixtureId: idSchema,
      label: z.string(),
      teams: z.string(),
      before: slotSchema,
      after: slotSchema,
    }),
  ),
  skipped: z.array(
    z.object({
      fixtureId: idSchema,
      label: z.string(),
      reason: z.enum(["in-progress", "finished"]),
    }),
  ),
  /** Conflicts the change creates: present after it, not before. */
  conflicts: z.array(scheduleConflictSchema),
  /** A drafted combined notice for the organiser to edit (I8). */
  notice: z.string(),
  /** Send back to apply exactly this change (the matches and their slots as previewed). */
  token: z.string(),
});
export type BulkPreview = z.infer<typeof bulkPreviewSchema>;
