import type { DeskFixture, Result, ResultChange } from "@football/schemas";

/**
 * How a match was decided, as a suffix: " after extra time", or for a shoot-out its winner
 * and score, " (Kerikeri won 4-3 on penalties)", since the score itself is level.
 */
export function deciderText(
  r: {
    decidedBy?: Result["decidedBy"] | undefined;
    homePenalties?: number | null | undefined;
    awayPenalties?: number | null | undefined;
  },
  f?: Pick<DeskFixture, "home" | "away">,
): string {
  if (r.decidedBy === "EXTRA_TIME") return " after extra time";
  if (r.decidedBy !== "PENALTIES" || r.homePenalties == null || r.awayPenalties == null) return "";
  const [home, away] = [r.homePenalties, r.awayPenalties];
  const winner = home > away ? f?.home : away > home ? f?.away : undefined;
  const score = `${Math.max(home, away)}-${Math.min(home, away)}`;
  return winner ? ` (${winner.name} won ${score} on penalties)` : ` (${score} on penalties)`;
}

export const scoreLine = (f: Pick<DeskFixture, "home" | "away">, r: Result | null) =>
  r
    ? `${f.home.name} ${r.homeGoals}-${r.awayGoals} ${f.away.name}${deciderText(r, f)}`
    : `${f.home.name} v ${f.away.name}`;

/** Both teams known: always in the pool stage; in a bracket once its sources are decided. */
export const teamsKnown = (f: Pick<DeskFixture, "home" | "away">) =>
  f.home.id !== null && f.away.id !== null;

/** One line describing an entry, for the save status and the unsaved list. */
export function changeSummary(f: DeskFixture, change: ResultChange, forfeitGoals: number): string {
  const where = `${f.ageGroupName} ${f.label}`;
  switch (change.kind) {
    case "score":
      return `${where}: ${f.home.name} ${change.homeGoals}-${change.awayGoals} ${f.away.name}${deciderText(change, f)}`;
    case "forfeit": {
      const [loser, winner] = change.forfeitedBy === "HOME" ? [f.home, f.away] : [f.away, f.home];
      return `${where}: ${loser.name} forfeited (${winner.name} win ${forfeitGoals}-0)`;
    }
    case "clear":
      return `${where}: result cleared`;
  }
}

export const STATUS_LABEL: Record<DeskFixture["status"], string> = {
  awaiting: "Awaiting result",
  "in-progress": "In progress",
  finished: "Finished",
  "not-played": "Not played",
  postponed: "Postponed",
  cancelled: "Cancelled",
};
