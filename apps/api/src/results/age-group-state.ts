import {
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
import type {
  AgeGroupBracket,
  DeskFixture,
  FixtureTeam,
  PoolStandings,
  Result,
} from "@football/schemas";
import { ConflictException } from "@nestjs/common";
import { structureOf } from "../draw/structure.js";
import type { Prisma } from "../generated/prisma/client.js";
import { DESK_FIXTURE_INCLUDE, toDeskFixture, toResult } from "./desk-fixture.js";
import { loadPool, poolResultOf, standingsOf, type LoadedPool } from "./pool-standings.js";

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
  // Fixtures of groups fed by an earlier stage: their teams are resolved, like a match's.
  const fed = await db.fixture.findMany({
    where: { ageGroupId, stage: "POOL", homeTeamId: null },
    include: DESK_FIXTURE_INCLUDE,
    orderBy: { sequence: "asc" },
  });
  const teams = await db.teamEntry.findMany({
    where: { ageGroupId },
    select: { id: true, name: true, status: true },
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
    fed,
    teamNames: new Map(teams.map((t) => [t.id, t.name])),
    withdrawn: new Set(teams.filter((t) => t.status === "WITHDRAWN").map((t) => t.id)),
  };
}
export type AgeGroupState = Awaited<ReturnType<typeof loadAgeGroupState>>;

/** A "what if" applied on top of the stored state, for previews and checks. */
export interface Scenario {
  rules: StandingsRules;
  /**
   * A group fixture's result replaced (null: cleared). `teams` are the teams it is
   * entered for, needed when the group is fed by an earlier stage.
   */
  poolResult?: { fixtureId: string; result: PoolResult | null; teams?: readonly [string, string] };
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
      const teams = overridden ? scenario.poolResult?.teams : undefined;
      const home = teams?.[0] ?? f.result?.homeTeamId ?? f.homeTeamId;
      const away = teams?.[1] ?? f.result?.awayTeamId ?? f.awayTeamId;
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
          // An empty order only leaves the stored decision out (to check without it).
          ...(extra && extra.order.length > 0 ? [{ order: extra.order }] : []),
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

/** Fixtures whose teams are resolved rather than stored: matches and fed groups' games. */
export function resolvedRows(state: AgeGroupState) {
  return [...state.fed, ...state.bracket].sort((a, b) => a.sequence - b.sequence);
}

/** A pool's table for the organiser app and the public site, names from the state. */
export function groupStandingsView(
  state: AgeGroupState,
  pool: { id: string; name: string },
  standings: Standings,
): PoolStandings {
  const ref = (id: string) => ({ id, name: state.teamNames.get(id) ?? "?" });
  return {
    poolId: pool.id,
    poolName: pool.name,
    groupName: groupName(state, pool.name),
    complete: standings.complete,
    rows: standings.rows.map(({ teamId, ...row }) => ({
      team: ref(teamId),
      withdrawn: state.withdrawn.has(teamId),
      ...row,
    })),
    unresolvedTies: standings.unresolvedTies.map((tie) => tie.map(ref)),
  };
}

/**
 * Every pool's table that can be shown: groups whose teams are known. Before the draw is
 * locked, a format's pools are tabled from their placements.
 */
export function poolTables(state: AgeGroupState, scenario: Scenario): PoolStandings[] {
  const evaluated = evaluate(state, scenario);
  return state.pools.flatMap((pool) => {
    const standings =
      evaluated.standings.get(pool.id) ??
      (state.structure ? null : standingsOf(pool, scenario.rules));
    return standings ? [groupStandingsView(state, pool, standings)] : [];
  });
}

/** A group's name as shown ("Pool A", "Cup group"), from the structure. */
export function groupName(state: AgeGroupState, code: string): string {
  const group = state.structure?.stages.flatMap((s) => s.groups).find((g) => g.code === code);
  return group?.name ?? `Pool ${code}`;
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
  // A fed group's place is shown by what fills it: "Winner Group A".
  const filledBy = group?.slots[source.place - 1];
  if (filledBy && filledBy.kind !== "draw") {
    return { id: null, name: describeSlot(filledBy, state.structure) };
  }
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
    resolvedRows(state).map((row) => [row.id, bracketDeskFixture(state, row, now.get(row.code))]),
  );
}

/** Bracket sides that change, in words, for a preview (E3). */
export function describeBracketChanges(
  state: AgeGroupState,
  before: ResolvedBracket,
  after: ResolvedBracket,
): { label: string; before: string; after: string }[] {
  const byCode = new Map(resolvedRows(state).map((f) => [f.code, f]));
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

/** "Playoff A" → "playoff-a": a block's address on the public site. */
export const slugOf = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "stage";

/**
 * The block each fixture after the first stage is shown in, by code: one per section of
 * a stage ("Cup", "Plate"), named by the section, with a slug unique in the age group.
 */
export function blocksOf(state: AgeGroupState): Map<string, { slug: string; name: string }> {
  const first = state.structure?.stages[0]?.code;
  const keys = new Map<string, { slug: string; name: string }>();
  const used = new Set<string>();
  const out = new Map<string, { slug: string; name: string }>();
  for (const f of state.generated.values()) {
    if (f.stage === first) continue;
    const key = `${f.stage}/${f.section}`;
    let block = keys.get(key);
    if (!block) {
      let slug = slugOf(f.section);
      if (used.has(slug)) slug = `${slugOf(f.stage)}-${slug}`;
      used.add(slug);
      block = { slug, name: f.section };
      keys.set(key, block);
    }
    out.set(f.code, block);
  }
  return out;
}

/**
 * Every stage after the first, shown in blocks: one per section of a stage's matches
 * ("Cup", "Plate"), with the stage's group games under the stage's name; and the final
 * placings (E2, E3; decisions 0008 §6 and 0012).
 */
export function bracketView(state: AgeGroupState, rules: StandingsRules): AgeGroupBracket {
  const evaluated = evaluate(state, { rules });
  const fixtures = bracketDeskFixtures(state, rules);
  const blockOf = blocksOf(state);
  const blocks = new Map<string, { bracket: string; name: string; fixtures: DeskFixture[] }>();
  for (const row of resolvedRows(state)) {
    const at = blockOf.get(row.code);
    const shown = fixtures.get(row.id);
    if (!at || !shown) continue;
    const block = blocks.get(at.slug) ?? { bracket: at.slug, name: at.name, fixtures: [] };
    block.fixtures.push(shown);
    blocks.set(at.slug, block);
  }
  return {
    ageGroupId: state.ageGroupId,
    brackets: [...blocks.values()],
    placings: blocks.size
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
