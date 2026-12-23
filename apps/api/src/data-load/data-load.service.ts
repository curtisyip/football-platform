import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import type {
  AgeGroupStandings,
  CurrentUser,
  DeskFixture,
  ResultChange,
  TournamentDetail,
} from "@football/schemas";
import { PrismaService } from "../database/prisma.service.js";
import { AgeGroupsService } from "../age-groups/age-groups.service.js";
import { DrawService } from "../draw/draw.service.js";
import { StructureService } from "../draw/structure.service.js";
import { ResultsService } from "../results/results.service.js";
import { MatchDaysService } from "../scheduling/match-days.service.js";
import { StandingsService } from "../results/standings.service.js";
import { TeamsService } from "../teams/teams.service.js";
import { TournamentsService } from "../tournaments/tournaments.service.js";
import { formatFor, nameKey, type LoadInput, type MatchRow, type ReferenceRow } from "./input.js";

/**
 * The one-off data load (C7; decision 0010). It builds a new tournament from the
 * organiser's files through the same services the organiser app uses, so every step is
 * validated and audited as the organiser, and then reports where the organiser's matches
 * and the generated fixtures differ, and where our standings and placings differ from the
 * organiser's reference (the correctness gate, requirements section 7).
 */

export interface LoadOptions {
  organiserEmail: string;
  name: string;
  startDate: string;
  endDate: string;
}

export interface LoadReport {
  tournamentId: string;
  tournamentName: string;
  ageGroups: AgeGroupReport[];
  warnings: string[];
}

export interface AgeGroupReport {
  name: string;
  teams: number;
  fixtures: number;
  resultsApplied: number;
  /** Organiser rows that match no generated fixture, or could not be applied. */
  unmatchedRows: string[];
  /** Generated fixtures with no organiser row. */
  fixturesWithoutRow: string[];
  /** Rows whose home and away are the other way round from the generated fixture. */
  swapped: string[];
  /** Ties after every tiebreaker: decided from the reference, or left for the organiser. */
  ties: string[];
  /** Reference positions that differ from ours (the correctness gate). */
  differences: string[];
  referenceChecked: number;
  /** Matches given a match day from the date column. */
  matchDays: number;
}

@Injectable()
export class DataLoadService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tournaments: TournamentsService,
    private readonly ageGroups: AgeGroupsService,
    private readonly teams: TeamsService,
    private readonly draw: DrawService,
    private readonly structures: StructureService,
    private readonly results: ResultsService,
    private readonly standings: StandingsService,
    private readonly matchDays: MatchDaysService,
  ) {}

  async run(input: LoadInput, options: LoadOptions): Promise<LoadReport> {
    const user = await this.organiser(options.organiserEmail);
    const warnings: string[] = [];
    let tournament = await this.tournaments.create(user, {
      name: options.name,
      startDate: options.startDate,
      endDate: options.endDate,
      timeZone: "Pacific/Auckland",
    });
    if (input.rules) {
      tournament = await this.tournaments.updateRules(user, tournament.id, input.rules);
    } else if (
      input.matches.some(
        (m) =>
          m.stage === "POOL" && m.result?.kind === "score" && m.result.decidedBy === "PENALTIES",
      )
    ) {
      // Pool shoot-outs in the results and no rules.json: play them (decision 0011 §4).
      tournament = await this.tournaments.updateRules(user, tournament.id, {
        ...tournament.rules,
        shootOuts: { ...tournament.rules.shootOuts, enabled: true },
      });
      warnings.push(
        "Some pool matches went to a shoot-out, so level pool matches go to a shoot-out in this tournament (the default points: 3 to the winner, 0 to the loser).",
      );
    }

    const ageGroupNames: string[] = [];
    for (const t of input.teams) {
      if (!ageGroupNames.some((n) => nameKey(n) === nameKey(t.ageGroup))) {
        ageGroupNames.push(t.ageGroup);
      }
    }
    const reports: AgeGroupReport[] = [];
    for (const name of ageGroupNames) {
      const teams = input.teams.filter((t) => nameKey(t.ageGroup) === nameKey(name)).length;
      tournament = await this.ageGroups.add(user, tournament.id, {
        name,
        teamCap: Math.max(16, teams),
        standingsPublic: true,
        bornOnOrAfter: null,
        format: formatFor(input.teams, name),
      });
      reports.push(await this.loadAgeGroup(user, tournament, name, input, warnings));
    }
    return {
      tournamentId: tournament.id,
      tournamentName: tournament.name,
      ageGroups: reports,
      warnings,
    };
  }

  private async organiser(email: string): Promise<CurrentUser> {
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user) throw new Error(`No account for ${email}. Create it with user:create first.`);
    if (user.role !== "ORGANISER") throw new Error(`${email} is not an organiser account.`);
    return { id: user.id, email: user.email, name: user.name, role: user.role };
  }

  private async loadAgeGroup(
    user: CurrentUser,
    tournament: TournamentDetail,
    name: string,
    input: LoadInput,
    warnings: string[],
  ): Promise<AgeGroupReport> {
    const ageGroupId = tournament.ageGroups.find((a) => nameKey(a.name) === nameKey(name))?.id;
    if (!ageGroupId) throw new Error(`Age group ${name} was not created.`);
    const tid = tournament.id;
    // The age group's own stages (decision 0012 §6), set before teams go into its groups.
    const structure = input.structures.get(nameKey(name));
    if (structure) await this.structures.set(user, tid, ageGroupId, structure);
    const inAgeGroup = <T extends { ageGroup: string }>(rows: T[]) =>
      rows.filter((r) => nameKey(r.ageGroup) === nameKey(name));

    // Teams and pools (C2, C3, D6). Club warnings are kept: they never block (rule 6).
    const teamRows = inAgeGroup(input.teams);
    const teamIds = new Map<string, string>();
    for (const row of teamRows) {
      const result = await this.teams.add(user, tid, ageGroupId, {
        name: row.team,
        clubName: row.club,
        seed: row.seed,
        contactName: row.contactName,
        contactEmail: row.contactEmail,
        contactPhone: row.contactPhone,
      });
      for (const w of result.warnings) warnings.push(`${name} ${row.team}: ${w.message}`);
      const created = result.ageGroup.teams.find((t) => nameKey(t.name) === nameKey(row.team));
      if (!created) throw new Error(`${row.team} was not created.`);
      teamIds.set(nameKey(row.team), created.id);
    }
    const detail = await this.ageGroups.getDetail(user, tid, ageGroupId);
    for (const row of teamRows) {
      const poolId = detail.pools.find((p) => p.name === row.pool)?.id ?? null;
      const result = await this.teams.place(
        user,
        tid,
        ageGroupId,
        teamIds.get(nameKey(row.team)) ?? "",
        poolId,
      );
      for (const w of result.warnings) warnings.push(`${name} ${row.pool}: ${w.message}`);
    }
    // Lock the draw: the generator creates the pool, Cup and Plate fixtures (E1, E2).
    await this.draw.lock(user, tid, ageGroupId);

    const report: AgeGroupReport = {
      name,
      teams: teamRows.length,
      fixtures: 0,
      resultsApplied: 0,
      unmatchedRows: [],
      fixturesWithoutRow: [],
      swapped: [],
      ties: [],
      differences: [],
      referenceChecked: 0,
      matchDays: 0,
    };
    const idOf = (team: string) => teamIds.get(nameKey(team)) ?? "";
    const rows = inAgeGroup(input.matches);
    const reference = inAgeGroup(input.reference);
    const matched = new Set<string>();
    const fixtures = async () =>
      (await this.results.deskView(user, tid)).fixtures.filter((f) => f.ageGroupId === ageGroupId);
    report.fixtures = (await fixtures()).length;

    const codes = new Map(
      (
        await this.prisma.fixture.findMany({
          where: { ageGroupId },
          select: { id: true, code: true },
        })
      ).map((f) => [f.id, f.code]),
    );
    // Whether a generated fixture is the one a row describes, once its teams are known: pool
    // rows by pool and team pair; Cup and Plate rows by bracket; with a structure, by the
    // row's own group or match (C7; decision 0012).
    const fits = (x: DeskFixture, row: MatchRow) =>
      !matched.has(x.id) &&
      samePair(x, idOf(row.home), idOf(row.away)) &&
      (row.target === null
        ? x.stage === row.stage
        : row.target.kind === "group"
          ? x.stage === "POOL" && x.poolName === row.target.code
          : row.target.codes.includes(codes.get(x.id) ?? ""));

    // A match's teams are known only once the matches feeding it have results, and a tie
    // after every tiebreaker is decided (H2), so rows are applied in passes: pool rows first,
    // then whatever the results so far have decided, until no more rows match.
    const days = new Map<string, string>();
    let pending = [
      ...rows.filter((r) => r.stage === "POOL"),
      ...rows.filter((r) => r.stage !== "POOL"),
    ];
    for (let progress = true; progress && pending.length > 0;) {
      progress = false;
      const current = await fixtures();
      for (const row of [...pending]) {
        const f = current.find((x) => fits(x, row));
        if (!f) continue;
        matched.add(f.id);
        pending = pending.filter((r) => r !== row);
        if (row.matchDay) days.set(f.id, row.matchDay);
        await this.apply(user, tid, f, row, idOf, report);
        progress = true;
      }
      // Ties the reference decides (H2) can let more rows match.
      if (!progress)
        progress =
          (await this.decideTies(user, tid, ageGroupId, reference, idOf, report, false)) > 0;
    }
    await this.decideTies(user, tid, ageGroupId, reference, idOf, report, true);
    // Match days from the date column (decision 0012 §7), one change per day.
    for (const date of [...new Set(days.values())].sort()) {
      const fixtureIds = [...days].filter(([, d]) => d === date).map(([id]) => id);
      const result = await this.matchDays.set(user, tid, ageGroupId, { fixtureIds, date });
      for (const w of result.warnings) warnings.push(`${name}: ${w.message}`);
    }
    report.matchDays = days.size;
    for (const row of pending) {
      const why = row.target
        ? `no ${row.target.name} match between them after the earlier results.`
        : row.stage === "POOL"
          ? "no pool match between them (are they in the same pool? is it a repeat?)."
          : `no ${row.stage === "CUP" ? "Cup" : "Plate"} match between them after the earlier results.`;
      report.unmatchedRows.push(`${describeRow(row)}: ${why}`);
    }
    for (const f of await fixtures()) {
      if (!matched.has(f.id)) {
        report.fixturesWithoutRow.push(`${f.label}: ${f.home.name} v ${f.away.name}`);
      }
    }

    await this.compare(user, tid, ageGroupId, reference, report);
    return report;
  }

  /** Saves a row's result to its fixture, turned round if the row has home and away swapped. */
  private async apply(
    user: CurrentUser,
    tid: string,
    f: DeskFixture,
    row: MatchRow,
    idOf: (team: string) => string,
    report: AgeGroupReport,
  ): Promise<void> {
    const swapped = f.home.id !== idOf(row.home);
    if (swapped)
      report.swapped.push(`${describeRow(row)} is ${f.label}: ${f.home.name} v ${f.away.name}`);
    if (!row.result) return;
    const change = toChange(row.result, swapped);
    try {
      await this.results.save(user, tid, f.id, {
        saveKey: randomUUID(),
        expectedVersion: f.resultVersion,
        change,
      });
      report.resultsApplied++;
    } catch (error) {
      report.unmatchedRows.push(`${describeRow(row)}: not applied: ${(error as Error).message}`);
    }
  }

  /**
   * Decides ties after every tiebreaker in complete groups from the reference order (H2),
   * lists each in the report, and returns how many it decided. Ties left for the organiser
   * are listed only on the last call (`final`), once every row has been applied.
   */
  private async decideTies(
    user: CurrentUser,
    tid: string,
    ageGroupId: string,
    reference: ReferenceRow[],
    idOf: (team: string) => string,
    report: AgeGroupReport,
    final: boolean,
  ): Promise<number> {
    let decided = 0;
    const standings = await this.standings.forAgeGroup(user, tid, ageGroupId);
    for (const pool of standings.pools) {
      for (const tie of pool.unresolvedTies) {
        const names = tie.map((t) => t.name).join(", ");
        const positions = new Map(
          reference.filter((r) => r.pool === pool.poolName).map((r) => [idOf(r.team), r.position]),
        );
        if (!pool.complete || !tie.every((t) => positions.has(t.id))) {
          if (final) {
            report.ties.push(
              `${pool.groupName}: ${names} are level; the organiser decides in the app.`,
            );
          }
          continue;
        }
        const order = [...tie]
          .sort((a, b) => (positions.get(a.id) ?? 0) - (positions.get(b.id) ?? 0))
          .map((t) => t.id);
        await this.standings.decideTie(user, tid, ageGroupId, pool.poolId, order);
        report.ties.push(`${pool.groupName}: ${names} were level; decided from the reference.`);
        decided++;
      }
    }
    return decided;
  }

  /** The correctness gate: the organiser's pool positions and final placings against ours. */
  private async compare(
    user: CurrentUser,
    tid: string,
    ageGroupId: string,
    reference: ReferenceRow[],
    report: AgeGroupReport,
  ): Promise<void> {
    if (reference.length === 0) return;
    const standings: AgeGroupStandings = await this.standings.forAgeGroup(user, tid, ageGroupId);
    const bracket = await this.standings.bracketFor(user, tid, ageGroupId);
    for (const r of reference) {
      report.referenceChecked++;
      const pool = standings.pools.find((p) => p.poolName === r.pool);
      const ours =
        r.table === "Final"
          ? (bracket.placings.find((p) => p.position === r.position)?.team?.name ?? null)
          : (pool?.rows.find((row) => row.position === r.position)?.team.name ?? null);
      if (!ours || nameKey(ours) !== nameKey(r.team)) {
        report.differences.push(
          `${r.table} position ${r.position}: reference ${r.team}, ours ${ours ?? "not decided yet"}.`,
        );
      }
    }
  }
}

function samePair(f: DeskFixture, a: string, b: string): boolean {
  return (f.home.id === a && f.away.id === b) || (f.home.id === b && f.away.id === a);
}

function describeRow(row: MatchRow): string {
  const label = row.label ? ` (${row.label})` : "";
  return `matches.csv line ${row.line}${label}, ${row.home} v ${row.away}`;
}

function toChange(result: NonNullable<MatchRow["result"]>, swapped: boolean): ResultChange {
  if (result.kind === "forfeit") {
    const side = result.forfeitedBy;
    return { kind: "forfeit", forfeitedBy: swapped ? (side === "HOME" ? "AWAY" : "HOME") : side };
  }
  const [homeGoals, awayGoals] = swapped
    ? [result.awayGoals, result.homeGoals]
    : [result.homeGoals, result.awayGoals];
  const [homePenalties, awayPenalties] = swapped
    ? [result.awayPenalties, result.homePenalties]
    : [result.homePenalties, result.awayPenalties];
  return {
    kind: "score",
    homeGoals,
    awayGoals,
    ...(result.decidedBy ? { decidedBy: result.decidedBy } : {}),
    ...(homePenalties !== null ? { homePenalties } : {}),
    ...(awayPenalties !== null ? { awayPenalties } : {}),
  };
}
