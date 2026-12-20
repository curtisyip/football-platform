/**
 * Pool standings and tiebreakers (H1 to H3; decision 0006). Pure: the same fixtures,
 * results, rules and decisions always give the same table. Standings are derived, never
 * stored (domain model principle 3).
 */

/** Tiebreakers after points, in the vocabulary the rule set stores. */
export const TIEBREAKERS = [
  "h2h-points",
  "h2h-goal-difference",
  "h2h-goals-for",
  "goal-difference",
  "goals-for",
  "wins",
  "goals-against",
] as const;
export type Tiebreaker = (typeof TIEBREAKERS)[number];

/** Plain-language names, for the organiser app and explanations. */
export const TIEBREAKER_LABELS: Record<Tiebreaker, string> = {
  "h2h-points": "Head-to-head points",
  "h2h-goal-difference": "Head-to-head goal difference",
  "h2h-goals-for": "Head-to-head goals scored",
  "goal-difference": "Goal difference",
  "goals-for": "Goals scored",
  wins: "Wins",
  "goals-against": "Fewest goals conceded",
};

export interface StandingsRules {
  points: { win: number; draw: number; loss: number };
  /** Applied after points, in order. A manual decision is always the last resort (H2). */
  tiebreakers: readonly Tiebreaker[];
  /** Restart head-to-head among teams still level after a partial split (H1). */
  reapplyHeadToHead: boolean;
}

/** Head-to-head before overall: the first provisional default, kept as an option (decision 0006 §1). */
export const HEAD_TO_HEAD_FIRST: readonly Tiebreaker[] = [
  "h2h-points",
  "h2h-goal-difference",
  "h2h-goals-for",
  "goal-difference",
  "goals-for",
];

/**
 * Defaults (H1, B3; decisions 0006 §1 and 0011). The tiebreaker order is the one the 2026
 * Elite Cup used in Cup Manager, overall before head-to-head: it reproduces every published
 * table of that event, where head-to-head first would move 6 of 29 teams.
 */
export const DEFAULT_STANDINGS_RULES: StandingsRules = {
  points: { win: 3, draw: 1, loss: 0 },
  tiebreakers: [
    "goal-difference",
    "goals-for",
    "h2h-points",
    "h2h-goal-difference",
    "h2h-goals-for",
  ],
  reapplyHeadToHead: true,
};

/** Problems with a rule set, in plain language. Empty means valid. */
export function standingsRulesProblems(rules: StandingsRules): string[] {
  const problems: string[] = [];
  const { win, draw, loss } = rules.points;
  if (![win, draw, loss].every((n) => Number.isInteger(n) && n >= 0 && n <= 10)) {
    problems.push("Points must be whole numbers from 0 to 10.");
  } else if (!(win > draw && draw >= loss)) {
    problems.push("A win must be worth more than a draw, and a draw at least as much as a loss.");
  }
  if (rules.tiebreakers.length === 0) problems.push("Choose at least one tiebreaker.");
  if (new Set(rules.tiebreakers).size !== rules.tiebreakers.length) {
    problems.push("Each tiebreaker can be used once.");
  }
  if (rules.tiebreakers.some((t) => !(TIEBREAKERS as readonly string[]).includes(t))) {
    problems.push("Unknown tiebreaker.");
  }
  return problems;
}

export interface PoolFixtureResult {
  homeTeamId: string;
  awayTeamId: string;
  /** null until the match is finished; unfinished matches do not count. */
  result: { homeGoals: number; awayGoals: number } | null;
}

/** The organiser's order for teams still level after every tiebreaker (H2). */
export interface TieDecision {
  order: readonly string[];
}

export type SeparatedBy = "points" | Tiebreaker | "manual";

export interface StandingsRow {
  teamId: string;
  /** 1-based. Teams in an unresolved tie share the position of the first of them. */
  position: number;
  /** True while this team is level with others after every tiebreaker. */
  tied: boolean;
  /** What placed this team apart from the teams level with it; null while tied. */
  separatedBy: SeparatedBy | null;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
}

export interface Standings {
  rows: StandingsRow[];
  /** Groups of team ids level after every tiebreaker with no decision that fits. */
  unresolvedTies: string[][];
  /** True when every fixture has a result: only then are positions final. */
  complete: boolean;
}

interface Record_ {
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
}

type Played = { home: string; away: string; homeGoals: number; awayGoals: number };

/** One block of the final order: one team, or several still level. */
interface Block {
  teamIds: string[];
  separatedBy: SeparatedBy | null;
}

/**
 * Standings for one pool. `teamIds` is the pool in draw order, which also orders teams
 * that remain level. Results must be whole, non-negative goals; fixtures must be
 * between teams of the pool.
 */
export function computeStandings(input: {
  teamIds: readonly string[];
  fixtures: readonly PoolFixtureResult[];
  rules: StandingsRules;
  decisions?: readonly TieDecision[];
}): Standings {
  const { teamIds, fixtures, rules } = input;
  const decisions = input.decisions ?? [];
  const members = new Set(teamIds);
  if (members.size !== teamIds.length) throw new Error("A team is listed twice in the pool.");
  const problems = standingsRulesProblems(rules);
  if (problems.length > 0) throw new Error(problems.join(" "));

  const played: Played[] = [];
  for (const f of fixtures) {
    if (!members.has(f.homeTeamId) || !members.has(f.awayTeamId)) {
      throw new Error("A fixture involves a team outside the pool.");
    }
    if (f.homeTeamId === f.awayTeamId) throw new Error("A team cannot play itself.");
    if (!f.result) continue;
    const { homeGoals, awayGoals } = f.result;
    if (![homeGoals, awayGoals].every((g) => Number.isInteger(g) && g >= 0)) {
      throw new Error("Goals must be whole numbers, 0 or more.");
    }
    played.push({ home: f.homeTeamId, away: f.awayTeamId, homeGoals, awayGoals });
  }

  const recordOf = (teamId: string, among: ReadonlySet<string> | null): Record_ => {
    const r: Record_ = { played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0 };
    for (const m of played) {
      if (among && !(among.has(m.home) && among.has(m.away))) continue;
      const side = m.home === teamId ? "home" : m.away === teamId ? "away" : null;
      if (!side) continue;
      const scored = side === "home" ? m.homeGoals : m.awayGoals;
      const conceded = side === "home" ? m.awayGoals : m.homeGoals;
      r.played += 1;
      r.goalsFor += scored;
      r.goalsAgainst += conceded;
      if (scored > conceded) r.won += 1;
      else if (scored === conceded) r.drawn += 1;
      else r.lost += 1;
    }
    return r;
  };
  const pointsOf = (r: Record_) =>
    r.won * rules.points.win + r.drawn * rules.points.draw + r.lost * rules.points.loss;
  const overall = new Map(teamIds.map((id) => [id, recordOf(id, null)]));
  const overallOf = (id: string): Record_ => overall.get(id) ?? recordOf(id, null);

  /** Higher is better for every criterion. */
  const value = (criterion: Tiebreaker, teamId: string, among: ReadonlySet<string>): number => {
    switch (criterion) {
      case "h2h-points":
        return pointsOf(recordOf(teamId, among));
      case "h2h-goal-difference": {
        const r = recordOf(teamId, among);
        return r.goalsFor - r.goalsAgainst;
      }
      case "h2h-goals-for":
        return recordOf(teamId, among).goalsFor;
      case "goal-difference": {
        const r = overallOf(teamId);
        return r.goalsFor - r.goalsAgainst;
      }
      case "goals-for":
        return overallOf(teamId).goalsFor;
      case "wins":
        return overallOf(teamId).won;
      case "goals-against":
        return -overallOf(teamId).goalsAgainst;
    }
  };

  const drawOrder = new Map(teamIds.map((id, i) => [id, i]));
  const byDrawOrder = (ids: readonly string[]) =>
    [...ids].sort((a, b) => (drawOrder.get(a) ?? 0) - (drawOrder.get(b) ?? 0));

  /** Splits teams into groups of equal value, best first, keeping draw order inside. */
  const split = (teams: readonly string[], valueOf: (id: string) => number): string[][] => {
    const groups = new Map<number, string[]>();
    for (const id of byDrawOrder(teams)) {
      const v = valueOf(id);
      groups.set(v, [...(groups.get(v) ?? []), id]);
    }
    return [...groups.entries()].sort((a, b) => b[0] - a[0]).map(([, ids]) => ids);
  };

  const isHeadToHead = (c: Tiebreaker) => c.startsWith("h2h-");

  const lastResort = (teams: string[]): Block[] => {
    const key = [...teams].sort().join("|");
    const decision = decisions.find(
      (d) => d.order.length === teams.length && [...d.order].sort().join("|") === key,
    );
    if (decision) return decision.order.map((id) => ({ teamIds: [id], separatedBy: "manual" }));
    return [{ teamIds: byDrawOrder(teams), separatedBy: null }];
  };

  /**
   * Orders a group level on everything so far, from criterion `index` on (decision 0006
   * §2). `h2h` carries the teams a run of head-to-head criteria is computed among, and the
   * index the run started at, while that run continues.
   */
  const separate = (
    teams: string[],
    index: number,
    h2h: { among: ReadonlySet<string>; start: number } | null,
  ): Block[] => {
    const criterion = rules.tiebreakers[index];
    if (!criterion) return lastResort(teams);
    const run = isHeadToHead(criterion) ? (h2h ?? { among: new Set(teams), start: index }) : null;
    const groups = split(teams, (id) => value(criterion, id, run?.among ?? new Set()));
    if (groups.length === 1) return separate(teams, index + 1, run);

    return groups.flatMap((group): Block[] => {
      if (group.length === 1) return [{ teamIds: group, separatedBy: criterion }];
      if (run && rules.reapplyHeadToHead) return separate(group, run.start, null);
      return separate(group, index + 1, run);
    });
  };

  const blocks = split(teamIds, (id) => pointsOf(overallOf(id))).flatMap((group): Block[] =>
    group.length === 1 ? [{ teamIds: group, separatedBy: "points" }] : separate(group, 0, null),
  );

  const rows: StandingsRow[] = [];
  const unresolvedTies: string[][] = [];
  for (const block of blocks) {
    const position = rows.length + 1;
    const tied = block.teamIds.length > 1;
    if (tied) unresolvedTies.push(block.teamIds);
    for (const teamId of block.teamIds) {
      const r = overallOf(teamId);
      rows.push({
        teamId,
        position,
        tied,
        separatedBy: tied ? null : block.separatedBy,
        ...r,
        goalDifference: r.goalsFor - r.goalsAgainst,
        points: pointsOf(r),
      });
    }
  }

  return {
    rows,
    unresolvedTies,
    complete: fixtures.length > 0 && fixtures.every((f) => f.result !== null),
  };
}

export interface StandingsChange {
  teamId: string;
  before: { position: number; tied: boolean; points: number };
  after: { position: number; tied: boolean; points: number };
}

/**
 * What a correction would change in a pool's table (G4; decision 0007 §4): every team
 * whose position, tie or points differ, in the new table's order, and whether the pool
 * stops or starts being complete.
 */
export function compareStandings(
  before: Standings,
  after: Standings,
): { changes: StandingsChange[]; completeBefore: boolean; completeAfter: boolean } {
  const earlier = new Map(before.rows.map((r) => [r.teamId, r]));
  const changes = after.rows.flatMap((row): StandingsChange[] => {
    const old = earlier.get(row.teamId);
    if (!old) throw new Error("The two tables are for different teams.");
    if (old.position === row.position && old.tied === row.tied && old.points === row.points) {
      return [];
    }
    return [
      {
        teamId: row.teamId,
        before: { position: old.position, tied: old.tied, points: old.points },
        after: { position: row.position, tied: row.tied, points: row.points },
      },
    ];
  });
  if (earlier.size !== after.rows.length)
    throw new Error("The two tables are for different teams.");
  return { changes, completeBefore: before.complete, completeAfter: after.complete };
}
