import {
  BRACKET_LABELS,
  bracketCascade,
  compareBrackets,
  describeSource,
  finalPlacings,
  getFormat,
  knockoutWinner,
  parseSource,
  resolveBracket,
  type CascadeFixture,
  type CascadeOutcome,
  type PoolPositions,
  type ResolvedBracket,
  type ResolvedFixture,
  type Standings,
  type StandingsRules,
} from "@football/engine";
import type { AgeGroupBracket, DeskFixture, FixtureTeam, Result } from "@football/schemas";
import { ConflictException } from "@nestjs/common";
import type { Prisma } from "../generated/prisma/client.js";
import { DESK_FIXTURE_INCLUDE, toDeskFixture, toResult } from "./desk-fixture.js";
import { loadPool, standingsOf, type LoadedPool } from "./pool-standings.js";

type Db = Prisma.TransactionClient;
type BracketRow = Prisma.FixtureGetPayload<{ include: typeof DESK_FIXTURE_INCLUDE }>;

/**
 * Everything an age group's standings and bracket are derived from (domain model
 * principle 3; decision 0008 §3): its pools with results and tie decisions, its bracket
 * fixtures with results, and its teams' names.
 */
export async function loadAgeGroupState(db: Db, ageGroupId: string) {
  const { format } = await db.ageGroup.findUniqueOrThrow({
    where: { id: ageGroupId },
    select: { format: true },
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
  return {
    ageGroupId,
    format: getFormat(format),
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
  poolResult?: { fixtureId: string; result: { homeGoals: number; awayGoals: number } | null };
  /** A tie decision replaced or added in one pool. */
  decision?: { poolId: string; setKey: string; order: readonly string[] };
  /** A knockout fixture's result replaced, entered for the teams now in it. */
  bracketResult?: { fixtureId: string; result: Result | null };
}

export interface Evaluated {
  standings: Map<string, Standings>;
  positions: PoolPositions[];
  fixtures: CascadeFixture[];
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

export function evaluate(state: AgeGroupState, scenario: Scenario): Evaluated {
  const standings = new Map<string, Standings>();
  for (const pool of state.pools) {
    const inPool = pool.fixtures.some((f) => f.id === scenario.poolResult?.fixtureId);
    const decision = scenario.decision?.poolId === pool.id ? scenario.decision : undefined;
    standings.set(
      pool.id,
      standingsOf(pool, scenario.rules, {
        ...(inPool && scenario.poolResult ? { override: scenario.poolResult } : {}),
        ...(decision ? { ignoreDecisionKey: decision.setKey, extraDecision: decision.order } : {}),
      }),
    );
  }
  const positions = state.pools.map((pool) => {
    const s = standings.get(pool.id);
    return {
      poolName: pool.name,
      complete: s?.complete ?? false,
      rows: (s?.rows ?? []).map((r) => ({
        teamId: r.teamId,
        position: r.position,
        tied: r.tied,
      })),
    };
  });
  const fixtures = state.bracket.map((f): CascadeFixture => {
    const replaced = scenario.bracketResult?.fixtureId === f.id;
    const stored = f.result;
    let result: CascadeFixture["result"] = null;
    if (replaced) {
      // Filled in below, once the teams now in the fixture are known.
      result = null;
    } else if (stored?.homeTeamId && stored.awayTeamId) {
      const winner = winnerOf(toResult(stored));
      if (winner) {
        result = { winner, homeTeamId: stored.homeTeamId, awayTeamId: stored.awayTeamId };
      }
    }
    return {
      code: f.code ?? f.id,
      home: parseSource(f.homeSource ?? ""),
      away: parseSource(f.awaySource ?? ""),
      started: f.startedAt !== null && !f.result,
      result,
    };
  });
  const replacement = scenario.bracketResult;
  if (replacement?.result) {
    const code = state.bracket.find((f) => f.id === replacement.fixtureId)?.code;
    const now = resolveBracket(positions, fixtures).get(code ?? "");
    const winner = winnerOf(replacement.result);
    if (now?.homeTeamId && now.awayTeamId && winner) {
      const index = fixtures.findIndex((f) => f.code === code);
      const target = fixtures[index];
      if (target) {
        fixtures[index] = {
          ...target,
          started: false,
          result: { winner, homeTeamId: now.homeTeamId, awayTeamId: now.awayTeamId },
        };
      }
    }
  }
  return { standings, positions, fixtures };
}

export function resolved(evaluated: Evaluated): ResolvedBracket {
  return resolveBracket(evaluated.positions, evaluated.fixtures);
}

/** What a scenario does to knockout matches under way, compared with the stored state. */
export function cascadeOf(
  state: AgeGroupState,
  current: Scenario,
  next: Scenario,
): CascadeOutcome & { before: ResolvedBracket; clearIds: string[] } {
  const before = evaluate(state, current);
  const after = evaluate(state, next);
  const outcome = bracketCascade(
    { pools: before.positions, fixtures: before.fixtures },
    { pools: after.positions, fixtures: after.fixtures },
  );
  const idOf = new Map(state.bracket.map((f) => [f.code, f.id]));
  // The fixture being changed is not "cleared": it is the change itself.
  const changing = next.bracketResult?.fixtureId;
  const clearIds = [...outcome.clearResults, ...outcome.undoKickOffs]
    .map((code) => idOf.get(code) ?? "")
    .filter((id) => id && id !== changing);
  return { ...outcome, before: resolved(before), clearIds };
}

/** A side as shown: the team, or the placeholder in words. */
export function sideOf(
  state: AgeGroupState,
  row: { homeSource: string | null; awaySource: string | null },
  side: "home" | "away",
  teamId: string | null,
): FixtureTeam {
  if (teamId) return { id: teamId, name: state.teamNames.get(teamId) ?? "?" };
  const source = side === "home" ? row.homeSource : row.awaySource;
  return { id: null, name: describeSource(parseSource(source ?? ""), labelOf(state)) };
}

function labelOf(state: AgeGroupState) {
  const labels = new Map(state.bracket.map((f) => [f.code, f.label]));
  return (code: string) => labels.get(code) ?? code;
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
  return compareBrackets(before, after).flatMap((c) => {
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
    const row = state.bracket.find((f) => f.id === id);
    if (!row) return [];
    const r = row.result;
    const result = r
      ? `${name(r.homeTeamId)} ${r.homeGoals}-${r.awayGoals} ${name(r.awayTeamId)}`
      : null;
    return [{ fixtureId: id, label: row.label, result }];
  });
}

/** The whole bracket view of an age group (E2, E3; decision 0008 §6). */
export function bracketView(state: AgeGroupState, rules: StandingsRules): AgeGroupBracket {
  const evaluated = evaluate(state, { rules });
  const now = resolved(evaluated);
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
      ? finalPlacings(now, state.format, evaluated.positions).map((p) => ({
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
