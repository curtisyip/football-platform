import { z } from "zod";
import { DEFAULT_THEME, themeSchema } from "./themes.js";
import { ageGroupSchema } from "./age-groups.js";
import { idSchema, isoDateSchema, nameSchema, optionalTextSchema } from "./common.js";
import { deskVolunteerSchema } from "./desk-access.js";
import { tournamentRulesSchema } from "./rules.js";

export const DEFAULT_TIME_ZONE = "Pacific/Auckland";

/** True for an IANA time zone name the runtime knows, e.g. "Pacific/Auckland". */
export function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-NZ", { timeZone: value });
    return value.includes("/") || value === "UTC";
  } catch {
    return false;
  }
}

export const timeZoneSchema = z
  .string()
  .trim()
  .refine(isValidTimeZone, "Choose a time zone such as Pacific/Auckland.");

/** Create or edit a tournament's own details (B1). Venues and pitches have their own endpoints. */
export const tournamentDetailsInputSchema = z
  .object({
    name: nameSchema(),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    timeZone: timeZoneSchema.default(DEFAULT_TIME_ZONE),
  })
  .refine((t) => t.endDate >= t.startDate, {
    message: "The end date cannot be before the start date.",
    path: ["endDate"],
  });
export type TournamentDetailsInput = z.input<typeof tournamentDetailsInputSchema>;
export type TournamentDetails = z.output<typeof tournamentDetailsInputSchema>;

/** An https link to a file the organiser hosts, or blank for none. */
export const httpsLinkSchema = z
  .string()
  .trim()
  .max(500, "Use at most 500 characters.")
  .refine((value) => value === "" || /^https:\/\/[^\s"'<>]+$/.test(value), {
    message: "Paste a link that starts with https://.",
  })
  .nullish()
  .transform((value) => (value ? value : null));

/**
 * What the public home page shows about the tournament (decision 0017): a hero photo and a
 * video for wide screens, both links to files the organiser hosts, an About text, key
 * dates (one per line) and an adult organiser contact. All optional.
 */
export const publicInfoSchema = z.object({
  /** The public site's colour theme (J11; decision 0019). */
  theme: themeSchema.default(DEFAULT_THEME),
  heroImageUrl: httpsLinkSchema,
  heroVideoUrl: httpsLinkSchema,
  about: optionalTextSchema(2000),
  keyDates: optionalTextSchema(1000),
  contactName: optionalTextSchema(120).refine((v) => v === null || !/[\r\n]/.test(v), {
    message: "Use a single line.",
  }),
  contactEmail: z
    .string()
    .trim()
    .max(200, "Use at most 200 characters.")
    .refine((value) => value === "" || z.email().safeParse(value).success, {
      message: "Enter an email address.",
    })
    .nullish()
    .transform((value) => (value ? value : null)),
  /**
   * Show goal scorers' names on the public site (J13; decision 0019). Off by default
   * [CONFIRM]: children's names next to their goals are new public data.
   */
  showScorers: z.boolean().default(false),
});
export type PublicInfoInput = z.input<typeof publicInfoSchema>;
export type PublicInfo = z.output<typeof publicInfoSchema>;

export const venueInputSchema = z.object({
  name: nameSchema(),
  address: optionalTextSchema(),
});
export type VenueInput = z.input<typeof venueInputSchema>;
export type VenueDetails = z.output<typeof venueInputSchema>;

export const pitchInputSchema = z.object({ name: nameSchema(60) });
export type PitchInput = z.input<typeof pitchInputSchema>;
export type PitchDetails = z.output<typeof pitchInputSchema>;

export const pitchSchema = z.object({ id: idSchema, name: z.string() });
export type Pitch = z.infer<typeof pitchSchema>;

export const venueSchema = z.object({
  id: idSchema,
  name: z.string(),
  address: z.string().nullable(),
  pitches: z.array(pitchSchema),
});
export type Venue = z.infer<typeof venueSchema>;

export const tournamentSummarySchema = z.object({
  id: idSchema,
  name: z.string(),
  startDate: isoDateSchema,
  endDate: isoDateSchema,
  timeZone: z.string(),
  /** How the signed-in user may use it: organiser (everything) or desk (scores only, A2). */
  access: z.enum(["organiser", "desk"]),
});
export type TournamentSummary = z.infer<typeof tournamentSummarySchema>;

export const tournamentDetailSchema = tournamentSummarySchema.extend({
  venues: z.array(venueSchema),
  ageGroups: z.array(ageGroupSchema),
  /** Standings rules (B3, H1; decision 0006). */
  rules: tournamentRulesSchema,
  /** Desk accounts that can enter scores here (A2; decision 0007 §1). */
  deskVolunteers: z.array(deskVolunteerSchema),
  /** The public home page's hero, About, key dates and contact (decision 0017). */
  publicInfo: publicInfoSchema,
});
export type TournamentDetail = z.infer<typeof tournamentDetailSchema>;
