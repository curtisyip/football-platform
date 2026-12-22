import {
  BRACKET_LABELS,
  compareResolutions,
  describeSlot,
  generateStageFixtures,
  getFormat,
  knockoutWinner,
  resolveStructure,
  stageCascade,
  type CompetitionStructure,
  type PoolResult,
  type ResolvedBracket,
  type ResolvedFixture,
  type Resolution,
  type StageCascadeInput,
  type StageFixture,
  type StageResult,
  type Standings,
  type StandingsRules,
} from "@football/engine";
import type { AgeGroupBracket, DeskFixture, FixtureTeam, Result } from "@football/schemas";
import { ConflictException } from "@nestjs/common";
import { structureOf } from "../draw/structure.js";
import type { Prisma } from "../generated/prisma/client.js";
import { DESK_FIXTURE_INCLUDE, toDeskFixture, toResult } from "./desk-fixture.js";
import { loadPool, poolResultOf, type LoadedPool } from "./pool-standings.js";

type Db = Prisma.TransactionClient;
type BracketRow = Prisma.FixtureGetPayload<{ include: typeof DESK_FIXTURE_INCLUDE }>;

/**
 * Everything an age group's standings and later stages are derived from (domain model
 * principle 3; decisions 0008 §3 and 0012): its structure, its pools with results and tie
 * decisions, its other fixtures with results, and its teams' names.
 */
export async function loadAgeGroupState(db: Db, ageGroupId: string) {
  const ageGroup = await db.ageGroup.findUniqueOrThrow({
    where: { id: ageGroupId },
    select: { format: true, structure: true, drawLockedAt: true },
  });
  const poolIds = await db.pool.findMany({
    where: { ageGroupId },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true },
  });
  const pools: LoadedPool[] = [];
  for (const p of poolIds) pools.push(await loadPool(db, p.id));
  const bracket = await db.fixture.findMany({
    where: { ageGroupId, stage: { not: "POOL" } },
    include: DESK_FIXTURE_INCLUDE,
    orderBy: { sequence: "asc" },
  });
  const teams = await db.teamEntry.findMany({
    where: { ageGroupId },
    select: { id: true, name: true },
  });
  const structure = structureOf({
    format: ageGroup.format,
    structure: ageGroup.structure,
    drawLockedAt: ageGroup.drawLockedAt,
    poolSizes: new Map(pools.map((p) => [p.name, p.placements.length])),
    matches: bracket,
  });
  return {
    ageGroupId,
    format: getFormat(ageGroup.format),
    structure,
    /** Every fixture the structure gives, by code. */
    generated: new Map<string, StageFixture>(
      structure ? generateStageFixtures(structure).map((f) => [f.code, f]) : [],
    ),
    pools,
    bracket,
    teamNames: new Map(teams.map((t) => [t.id, t.name])),
  };
}
export type AgeGroupState = Awaited<ReturnType<typeof loadAgeGroupState>>;

/** A "what if" applied on top of the stored state, for previews and checks. */
export interface Scenario {
  rules: StandingsRules;
  /** A pool fixture's result replaced (null: cleared). */
  poolResult?: { fixtureId: string; result: PoolResult | null };
  /** A tie decision replaced or added in one pool. */
  decision?: { poolId: string; setKey: string; order: readonly string[] };
  /** A knockout fixture's result replaced, entered for the teams now in it. */
  bracketResult?: { fixtureId: string; result: Result | null };
}

export interface Evaluated {
  /** Each pool's table, by pool id. */
  standings: Map<string, Standings>;
  /** Every fixture and group resolved; null before the draw is locked. */
  resolution: Resolution | null;
  input: StageCascadeInput | null;
}

/** The winning side of a stored knockout result, or null if it names none. */
export function winnerOf(result: Result): "home" | "away" | null {
  try {
    return knockoutWinner({
      outcome: result.outcome === "FORFEIT" ? "forfeit" : "played",
      forfeitedBy:
        result.forfeitedBy === "HOME" ? "home" : result.forfeitedBy === "AWAY" ? "away" : null,
      homeGoals: result.homeGoals,
      awayGoals: result.awayGoals,
      decidedBy:
        result.decidedBy === "PENALTIES"
          ? "penalties"
          : result.decidedBy === "EXTRA_TIME"
            ? "extra-time"
            : "normal",
      homePenalties: result.homePenalties,
      awayPenalties: result.awayPenalties,
    });
  } catch {
    return null;
  }
}

/** The resolver's input: the draw, every stored result, decisions and kick-offs. */
function inputOf(
  state: AgeGroupState,
  structure: CompetitionStructure,
  scenario: Scenario,
): StageCascadeInput {
  const results = new Map<string, StageResult>();
  const started = new Set<string>();
  for (const pool of state.pools) {
    for (const f of pool.fixtures) {
      if (f.startedAt && !f.result) started.add(f.code);
      const overridden = scenario.poolResult?.fixtureId === f.id;
      const score = overridden
        ? (scenario.poolResult?.result ?? null)
        : f.result
          ? poolResultOf(f.result)
          : null;
      const home = f.result?.homeTeamId ?? f.homeTeamId;
      const away = f.result?.awayTeamId ?? f.awayTeamId;
      if (score && home && away) {
        results.set(f.code, { homeTeamId: home, awayTeamId: away, score, winner: null });
      }
    }
  }
  for (const f of state.bracket) {
    if (f.startedAt && !f.result) started.add(f.code);
    if (scenario.bracketResult?.fixtureId === f.id) continue;
    const stored = f.result;
    if (stored?.homeTeamId && stored.awayTeamId) {
      results.set(f.code, {
        homeTeamId: stored.homeTeamId,
        awayTeamId: stored.awayTeamId,
        score: poolResultOf(stored),
        winner: winnerOf(toResult(stored)),
      });
    }
  }
  const decisions = Object.fromEntries(
    state.pools.map((pool) => {
      const extra = scenario.decision?.poolId === pool.id ? scenario.decision : undefined;
      return [
        pool.name,
        [
          ...pool.tieDecisions
            .filter((d) => d.setKey !== extra?.setKey)
            .map((d) => ({ order: d.teamIds })),
          ...(extra ? [{ order: extra.order }] : []),
        ],
      ];
    }),
  );
  const input: StageCascadeInput = {
    draw: Object.fromEntries(
      state.pools.map((p) => [p.name, p.placements.map((pl) => pl.teamEntry.id)]),
    ),
    results,
    rules: scenario.rules,
    decisions,
    started,
  };
  // A replaced knockout result is entered for the teams in the match now.
  const replacement = scenario.bracketResult;
  const row = state.bracket.find((f) => f.id === replacement?.fixtureId);
  if (row) started.delete(row.code);
  if (row && replacement?.result) {
    const now = resolveStructure(structure, input).fixtures.get(row.code);
    if (now?.homeTeamId && now.awayTeamId) {
      results.set(row.code, {
        homeTeamId: now.homeTeamId,
        awayTeamId: now.awayTeamId,
        score: poolResultOf(replacement.result),
        winner: winnerOf(replacement.result),
      });
    }
  }
  return input;
}

export function evaluate(state: AgeGroupState, scenario: Scenario): Evaluated {
  if (!state.structure) return { standings: new Map(), resolution: null, input: null };
  const input = inputOf(state, state.structure, scenario);
  const resolution = resolveStructure(state.structure, input);
  const standings = new Map<string, Standings>();
  for (const pool of state.pools) {
    const table = resolution.groups.get(pool.name)?.standings;
    if (table) standings.set(pool.id, table);
  }
  return { standings, resolution, input };
}

export function resolved(evaluated: Evaluated): ResolvedBracket {
  return evaluated.resolution?.fixtures ?? new Map<string, ResolvedFixture>();
}

/** Every stored fixture of the age group with its result, pool fixtures first. */
function storedRows(state: AgeGroupState) {
  return [...state.pools.flatMap((p) => p.fixtures), ...state.bracket];
}

/** What a scenario does to later matches under way, compared with the stored state. */
export function cascadeOf(
  state: AgeGroupState,
  current: Scenario,
  next: Scenario,
): {
  before: ResolvedBracket;
  resolved: ResolvedBracket;
  clearResults: string[];
  undoKickOffs: string[];
  clearIds: string[];
} {
  const before = evaluate(state, current);
  if (!state.structure || !before.input) {
    return {
      before: new Map(),
      resolved: new Map(),
      clearResults: [],
      undoKickOffs: [],
      clearIds: [],
    };
  }
  const after = inputOf(state, state.structure, next);
  const outcome = stageCascade(state.structure, before.input, after);
  const idOf = new Map(storedRows(state).map((f) => [f.code, f.id]));
  // The fixture being changed is not "cleared": it is the change itself.
  const changing = next.bracketResult?.fixtureId ?? next.poolResult?.fixtureId;
  const clearIds = [...outcome.clearResults, ...outcome.undoKickOffs]
    .map((code) => idOf.get(code) ?? "")
    .filter((id) => id && id !== changing);
  return {
    before: resolved(before),
    resolved: outcome.resolution.fixtures,
    clearResults: outcome.clearResults,
    undoKickOffs: outcome.undoKickOffs,
    clearIds,
  };
}

/** A side as shown: the team, or the placeholder in words. */
export function sideOf(
  state: AgeGroupState,
  row: { code: string },
  side: "home" | "away",
  teamId: string | null,
): FixtureTeam {
  if (teamId) return { id: teamId, name: state.teamNames.get(teamId) ?? "?" };
  const fixture = state.generated.get(row.code);
  const source = side === "home" ? fixture?.home : fixture?.away;
  if (!source || !state.structure) return { id: null, name: "?" };
  if (source.kind !== "place") return { id: null, name: describeSlot(source, state.structure) };
  const group = state.structure.stages
    .flatMap((s) => s.groups)
    .find((g) => g.code === source.group);
  return { id: null, name: `Place ${source.place} in ${group?.name ?? source.group}` };
}

/** A bracket fixture for the desk, with its sides resolved now. */
export function bracketDeskFixture(
  state: AgeGroupState,
  row: BracketRow,
  r: ResolvedFixture | undefined,
): DeskFixture {
  const home = sideOf(state, row, "home", r?.homeTeamId ?? null);
  const away = sideOf(state, row, "away", r?.awayTeamId ?? null);
  const base = toDeskFixture(row, { home, away });
  const winner = r?.winnerTeamId == null ? null : r.winnerTeamId === r.homeTeamId ? "HOME" : "AWAY";
  return {
    ...base,
    winner,
    flags: r?.resultForOtherTeams ? [...base.flags, "result-for-other-teams"] : base.flags,
  };
}

/** Every bracket fixture of the age group for the desk, keyed by id. */
export function bracketDeskFixtures(
  state: AgeGroupState,
  rules: StandingsRules,
): Map<string, DeskFixture> {
  const now = resolved(evaluate(state, { rules }));
  return new Map(
    state.bracket.map((row) => [row.id, bracketDeskFixture(state, row, now.get(row.code ?? ""))]),
  );
}

/** Bracket sides that change, in words, for a preview (E3). */
export function describeBracketChanges(
  state: AgeGroupState,
  before: ResolvedBracket,
  after: ResolvedBracket,
): { label: string; before: string; after: string }[] {
  const byCode = new Map(state.bracket.map((f) => [f.code, f]));
  return compareResolutions({ fixtures: before }, { fixtures: after }).flatMap((c) => {
    const row = byCode.get(c.code);
    if (!row) return [];
    return [
      {
        label: `${row.label} (${c.side})`,
        before: sideOf(state, row, c.side, c.before).name,
        after: sideOf(state, row, c.side, c.after).name,
      },
    ];
  });
}

/** The matches a cascade clears, for a preview or a refusal. */
export function describeClears(state: AgeGroupState, clearIds: readonly string[]) {
  const name = (id: string | null) => state.teamNames.get(id ?? "") ?? "?";
  return clearIds.flatMap((id) => {
    const row = storedRows(state).find((f) => f.id === id);
    if (!row) return [];
    const r = row.result;
    const result = r
      ? `${name(r.homeTeamId ?? row.homeTeamId)} ${r.homeGoals}-${r.awayGoals} ${name(r.awayTeamId ?? row.awayTeamId)}`
      : null;
    return [{ fixtureId: id, label: row.label, result }];
  });
}

/** The whole bracket view of an age group (E2, E3; decision 0008 §6). */
export function bracketView(state: AgeGroupState, rules: StandingsRules): AgeGroupBracket {
  const evaluated = evaluate(state, { rules });
  const fixtures = bracketDeskFixtures(state, rules);
  return {
    ageGroupId: state.ageGroupId,
    brackets: (["CUP", "PLATE"] as const)
      .map((bracket) => ({
        bracket,
        name: state.format.bracketNames[bracket] ?? BRACKET_LABELS[bracket],
        fixtures: state.bracket
          .filter((f) => f.stage === bracket)
          .flatMap((f) => fixtures.get(f.id) ?? []),
      }))
      .filter((b) => b.fixtures.length > 0),
    placings: state.bracket.length
      ? (evaluated.resolution?.placings ?? []).map((p) => ({
          position: p.position,
          team: p.teamId ? { id: p.teamId, name: state.teamNames.get(p.teamId) ?? "?" } : null,
        }))
      : [],
  };
}

/**
 * Refuses a change with no preview step (a tie decision, a rule change) when it would
 * change a knockout match already played or under way (E4; decision 0008 §5).
 */
export function assertBracketUntouched(
  state: AgeGroupState,
  current: Scenario,
  next: Scenario,
  ageGroupName: string,
): void {
  const { clearIds } = cascadeOf(state, current, next);
  if (clearIds.length === 0) return;
  const labels = describeClears(state, clearIds).map((c) => c.label);
  throw new ConflictException(
    `This would change the teams in ${ageGroupName} ${labels.join(", ")}, which already kicked off or have a result. Clear those results first.`,
  );
}
