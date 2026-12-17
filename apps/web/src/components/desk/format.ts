import type { DeskFixture, Result, ResultChange } from "@football/schemas";

export const scoreLine = (f: Pick<DeskFixture, "home" | "away">, r: Result | null) =>
  r
    ? `${f.home.name} ${r.homeGoals}-${r.awayGoals} ${f.away.name}`
    : `${f.home.name} v ${f.away.name}`;

/** One line describing an entry, for the save status and the unsaved list. */
export function changeSummary(f: DeskFixture, change: ResultChange, forfeitGoals: number): string {
  const where = `${f.ageGroupName} ${f.label}`;
  switch (change.kind) {
    case "score":
      return `${where}: ${f.home.name} ${change.homeGoals}-${change.awayGoals} ${f.away.name}`;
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
};
