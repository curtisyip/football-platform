import type { DeskFixture } from "@football/schemas";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Sun 15 Feb": a match day (decision 0012 §7), a calendar date, so read in UTC. */
export function formatMatchDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/**
 * Matches in the order they are played: by match day (undated last), then kick-off
 * (unplaced after placed, decision 0014), then sequence.
 */
export function inPlayOrder<
  T extends Pick<DeskFixture, "matchDay" | "sequence"> & Partial<Pick<DeskFixture, "placement">>,
>(fixtures: readonly T[]): T[] {
  const day = (f: T) => f.matchDay ?? "9999-12-31";
  const kickOff = (f: T) => f.placement?.startsAt ?? "~";
  return [...fixtures].sort(
    (x, y) =>
      day(x).localeCompare(day(y)) ||
      kickOff(x).localeCompare(kickOff(y)) ||
      x.sequence - y.sequence,
  );
}

/** The match days among these fixtures, earliest first. */
export function matchDaysOf(fixtures: readonly Pick<DeskFixture, "matchDay">[]): string[] {
  return [...new Set(fixtures.flatMap((f) => (f.matchDay ? [f.matchDay] : [])))].sort();
}
