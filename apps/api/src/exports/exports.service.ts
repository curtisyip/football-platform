import { Injectable, NotFoundException } from "@nestjs/common";
import type { CurrentUser, DeskFixture } from "@football/schemas";
import { ResultsService } from "../results/results.service.js";
import { StandingsService } from "../results/standings.service.js";
import { toCsv, type Cell } from "./csv.js";

export type ExportKind = "schedule" | "results" | "standings";

const STATUS: Record<DeskFixture["status"], string> = {
  awaiting: "Not yet played",
  "in-progress": "In progress",
  finished: "Finished",
  "not-played": "Not played",
  postponed: "Postponed",
  cancelled: "Cancelled",
};

/** Play order: day, kick-off, then the fixture order (as on the desk and public pages). */
function inPlayOrder(fixtures: DeskFixture[]): DeskFixture[] {
  return [...fixtures].sort(
    (a, b) =>
      (a.placement?.date ?? a.matchDay ?? "9999").localeCompare(
        b.placement?.date ?? b.matchDay ?? "9999",
      ) ||
      (a.placement?.startsAt ?? "~").localeCompare(b.placement?.startsAt ?? "~") ||
      a.sequence - b.sequence,
  );
}

/** "Penalties 4-3", "Extra time", "Forfeit by Kauri Park", or empty. */
function decider(f: DeskFixture): string {
  const r = f.result;
  if (!r) return "";
  if (r.outcome === "FORFEIT") {
    const by = r.forfeitedBy === "HOME" ? f.home.name : f.away.name;
    return `Forfeit by ${by}`;
  }
  if (r.decidedBy === "PENALTIES") return `Penalties ${r.homePenalties}-${r.awayPenalties}`;
  if (r.decidedBy === "EXTRA_TIME") return "Extra time";
  return "";
}

/**
 * CSV exports per age group (K1; decision 0016): schedule, results and standings, built
 * from the same views as the desk and the standings, so they always agree with them.
 */
@Injectable()
export class ExportsService {
  constructor(
    private readonly results: ResultsService,
    private readonly standings: StandingsService,
  ) {}

  async csv(
    user: CurrentUser,
    tournamentId: string,
    ageGroupId: string,
    kind: ExportKind,
  ): Promise<{ filename: string; body: string }> {
    const desk = await this.results.deskView(user, tournamentId);
    const ageGroup = desk.ageGroups.find((a) => a.id === ageGroupId);
    if (!ageGroup) throw new NotFoundException("Age group not found, or its draw is not locked.");
    const fixtures = inPlayOrder(desk.fixtures.filter((f) => f.ageGroupId === ageGroupId));
    const filename = `${slug(desk.tournament.name)}-${slug(ageGroup.name)}-${kind}.csv`;

    let rows: Cell[][];
    if (kind === "schedule") {
      rows = [
        ["Date", "Kick-off", "Venue", "Pitch", "Match", "Home", "Away", "Status"],
        ...fixtures.map((f) => [
          f.placement?.date ?? f.matchDay,
          f.placement?.time ?? null,
          f.placement?.venueName ?? null,
          f.placement?.pitchName ?? null,
          f.label,
          f.home.name,
          f.away.name,
          STATUS[f.status],
        ]),
      ];
    } else if (kind === "results") {
      rows = [
        [
          "Date",
          "Kick-off",
          "Match",
          "Home",
          "Home goals",
          "Away goals",
          "Away",
          "Decided by",
          "Status",
        ],
        ...fixtures.map((f) => [
          f.placement?.date ?? f.matchDay,
          f.placement?.time ?? null,
          f.label,
          f.home.name,
          f.result?.homeGoals ?? null,
          f.result?.awayGoals ?? null,
          f.away.name,
          decider(f),
          STATUS[f.status],
        ]),
      ];
    } else {
      const s = await this.standings.forAgeGroup(user, tournamentId, ageGroupId);
      rows = [
        [
          "Group",
          "Position",
          "Team",
          "Played",
          "Won",
          "Drawn",
          "Lost",
          "Goals for",
          "Goals against",
          "Goal difference",
          "Points",
          "Note",
        ],
        ...s.pools.flatMap((p) =>
          p.rows.map((r) => [
            p.groupName,
            r.position,
            r.team.name,
            r.played,
            r.won,
            r.drawn,
            r.lost,
            r.goalsFor,
            r.goalsAgainst,
            r.goalDifference,
            r.points,
            [r.withdrawn ? "Withdrawn" : "", r.tied ? "Tied" : "", p.complete ? "" : "Not final"]
              .filter(Boolean)
              .join("; "),
          ]),
        ),
      ];
    }
    return { filename, body: toCsv(rows) };
  }
}

/** A safe file name part: "Elite Cup 2026" → "elite-cup-2026". */
function slug(text: string): string {
  return (
    text
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "export"
  );
}
