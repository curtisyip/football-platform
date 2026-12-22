/**
 * Schedule conflicts (F2; decision 0014). Warnings only: the organiser can place a match
 * anyway (F3, rule 6). Pure: times are numbers (milliseconds), so no clock or time zone.
 */
import type { CompetitionStructure, SlotSource } from "./stages.js";
import { generateStageFixtures } from "./stages.js";

/** Match length and minimum rest between a team's matches, in minutes (B3 [CONFIRM]). */
export interface ScheduleRules {
  matchMinutes: number;
  minRestMinutes: number;
}

/** Provisional defaults until the organiser confirms them (decision 0014). */
export const DEFAULT_SCHEDULE_RULES: ScheduleRules = { matchMinutes: 30, minRestMinutes: 30 };

/** Plain-language problems with schedule rules; empty when they can be used. */
export function scheduleRulesProblems(rules: ScheduleRules): string[] {
  const problems: string[] = [];
  if (!Number.isInteger(rules.matchMinutes) || rules.matchMinutes < 5 || rules.matchMinutes > 180) {
    problems.push("A match must last a whole number of minutes from 5 to 180.");
  }
  if (
    !Number.isInteger(rules.minRestMinutes) ||
    rules.minRestMinutes < 0 ||
    rules.minRestMinutes > 600
  ) {
    problems.push("The rest gap must be a whole number of minutes from 0 to 600.");
  }
  return problems;
}

/**
 * The fixtures each fixture waits for, by fixture code: the matches whose winner or loser
 * it takes, and every fixture of a group whose positions it takes. Through a fed group's
 * slots, a group fixture waits for what fills its two places.
 */
export function fixtureFeeders(structure: CompetitionStructure): Map<string, string[]> {
  const fixtures = generateStageFixtures(structure);
  const groups = new Map(structure.stages.flatMap((s) => s.groups.map((g) => [g.code, g])));
  const ofGroup = new Map<string, string[]>();
  for (const f of fixtures) {
    if (f.group) ofGroup.set(f.group, [...(ofGroup.get(f.group) ?? []), f.code]);
  }
  const from = (source: SlotSource): string[] => {
    switch (source.kind) {
      case "position":
        return ofGroup.get(source.group) ?? [];
      case "winner":
      case "loser":
        return [source.match];
      default:
        return [];
    }
  };
  const result = new Map<string, string[]>();
  for (const f of fixtures) {
    const sides = [f.home, f.away].flatMap((side) => {
      if (side.kind !== "place") return from(side);
      const slot = groups.get(side.group)?.slots[side.place - 1];
      return slot ? from(slot) : [];
    });
    result.set(f.code, [...new Set(sides)]);
  }
  return result;
}

/**
 * How a pitch is named in messages: a bare number reads "Pitch 3"; with several venues the
 * venue comes first, "Kauri Park Domain · Pitch 3".
 */
export function pitchLabel(venueName: string, pitchName: string, severalVenues: boolean): string {
  const pitch = /^\d+$/.test(pitchName.trim()) ? `Pitch ${pitchName.trim()}` : pitchName;
  return severalVenues ? `${venueName} · ${pitch}` : pitch;
}

/** A fixture as the conflict check sees it. */
export interface ScheduledMatch {
  id: string;
  /** Shown in messages, e.g. "U10 Pool A, round 1". */
  label: string;
  /** null when not placed. */
  pitchId: string | null;
  pitchName: string | null;
  /** Kick-off in milliseconds; null when not placed. */
  start: number | null;
  /** The teams known to play it (placeholders that are not decided yet are left out). */
  teams: readonly { id: string; name: string }[];
  /** Ids of the fixtures it waits for (fixtureFeeders, as ids). */
  feeders: readonly string[];
}

export type ConflictKind = "team-clash" | "pitch-clash" | "rest-gap" | "before-feeder";

export interface ScheduleConflict {
  kind: ConflictKind;
  /** The fixtures involved, in kick-off order. */
  fixtureIds: string[];
  message: string;
}

const MINUTE = 60_000;

/** Every conflict among placed matches, in kick-off order of the first match involved. */
export function scheduleConflicts(
  matches: readonly ScheduledMatch[],
  rules: ScheduleRules,
  formatTime: (ms: number) => string,
): ScheduleConflict[] {
  const length = rules.matchMinutes * MINUTE;
  const rest = rules.minRestMinutes * MINUTE;
  type Placed = ScheduledMatch & { start: number };
  const placed = matches
    .filter((m): m is Placed => m.start !== null && m.pitchId !== null)
    .sort((a, b) => a.start - b.start || a.label.localeCompare(b.label));
  const byId = new Map(placed.map((m) => [m.id, m]));
  const out: ScheduleConflict[] = [];

  for (let i = 0; i < placed.length; i++) {
    const a = placed[i] as Placed;
    for (let j = i + 1; j < placed.length; j++) {
      const b = placed[j] as Placed;
      const gap = b.start - (a.start + length);
      if (gap >= rest && gap >= 0) break; // sorted: later matches are further away still
      const overlap = gap < 0;
      if (overlap && a.pitchId === b.pitchId) {
        out.push({
          kind: "pitch-clash",
          fixtureIds: [a.id, b.id],
          message: `${a.pitchName} is double-booked at ${formatTime(b.start)}: ${a.label} and ${b.label}.`,
        });
      }
      for (const t of a.teams) {
        if (!b.teams.some((x) => x.id === t.id)) continue;
        out.push(
          overlap
            ? {
                kind: "team-clash",
                fixtureIds: [a.id, b.id],
                message: `${t.name} play two matches at once: ${a.label} at ${formatTime(a.start)} and ${b.label} at ${formatTime(b.start)}.`,
              }
            : {
                kind: "rest-gap",
                fixtureIds: [a.id, b.id],
                message: `${t.name} have ${Math.round(gap / MINUTE)} minutes' rest between ${a.label} and ${b.label}; the minimum is ${rules.minRestMinutes}.`,
              },
        );
      }
    }
  }

  for (const m of placed) {
    const early = m.feeders
      .map((id) => byId.get(id))
      .filter((f): f is Placed => f !== undefined && f.start + length > m.start);
    if (early.length === 0) continue;
    const last = early.reduce((x, y) => (y.start > x.start ? y : x));
    out.push({
      kind: "before-feeder",
      fixtureIds: [...early.map((f) => f.id), m.id],
      message: `${m.label} at ${formatTime(m.start)} starts before ${early.length === 1 ? "the match it waits for ends" : `${early.length} matches it waits for end`}: ${last.label} ends at ${formatTime(last.start + length)}.`,
    });
  }

  const first = (c: ScheduleConflict) =>
    Math.min(...c.fixtureIds.map((id) => byId.get(id)?.start ?? Infinity));
  return out.sort((x, y) => first(x) - first(y));
}
