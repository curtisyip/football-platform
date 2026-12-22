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

/**
 * A level pool match settled by a shoot-out (decision 0011 §4): points for the shoot-out
 * winner and loser, and whether the winner is also counted one extra goal, as Cup Manager
 * records it (0-0 and a shoot-out counts as 1-0).
 */
export interface ShootOutRules {
  win: number;
  loss: number;
  winnerGoal: boolean;
}

/**
 * The 2026 Elite Cup's points, confirmed by the organiser (decision 0011 §4). No extra goal
 * by default: a shoot-out keeps the score as played and shows who won on penalties.
 */
export const DEFAULT_SHOOT_OUT_RULES: ShootOutRules = { win: 3, loss: 0, winnerGoal: false };

export interface StandingsRules {
  points: { win: number; draw: number; loss: number };
  /** How a pool match settled by a shoot-out scores; the default when left out. */
  shootOut?: ShootOutRules;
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
  if (rules.shootOut) {
    const { win: soWin, loss: soLoss } = rules.shootOut;
    if (![soWin, soLoss].every((n) => Number.isInteger(n) && n >= 0 && n <= 10)) {
      problems.push("Shoot-out points must be whole numbers from 0 to 10.");
    } else if (soWin <= soLoss) {
      problems.push("A shoot-out win must be worth more than a shoot-out loss.");
    }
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

/** A pool match's score; a level one may name the shoot-out winner (decision 0011 §4). */
export interface PoolResult {
  homeGoals: number;
  awayGoals: number;
  shootOutWinner?: "home" | "away" | null;
}

export interface PoolFixtureResult {
  homeTeamId: string;
  awayTeamId: string;
  /** null until the match is finished; unfinished matches do not count. */
  result: PoolResult | null;
}

/**
 * Problems with a pool match's score, in plain language (G3; decision 0011 §4). Without
 * shoot-outs a pool match is just a score. With them, a level match needs the shoot-out
 * score, which cannot end level, and a match with a winner has none.
 */
export function poolResultProblems(
  score: {
    homeGoals: number;
    awayGoals: number;
    extraTime: boolean;
    homePenalties: number | null;
    awayPenalties: number | null;
  },
  shootOuts: boolean,
): string[] {
  const hasPenalties = score.homePenalties != null || score.awayPenalties != null;
  if (!shootOuts) {
    return score.extraTime || hasPenalties
      ? ["Extra time and penalties are recorded only in knockout matches."]
      : [];
  }
  if (score.extraTime)
    return ["Pool matches have no extra time: a level match goes to a shoot-out."];
  if (score.homeGoals !== score.awayGoals) {
    return hasPenalties ? ["Only a level match goes to a shoot-out."] : [];
  }
  if (score.homePenalties == null || score.awayPenalties == null) {
    return ["A level pool match goes to a shoot-out: enter the shoot-out score."];
  }
  if (score.homePenalties === score.awayPenalties) return ["A penalty shoot-out cannot end level."];
  return [];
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
  /** Includes shoot-outs won (decision 0011 §4). */
  won: number;
  drawn: number;
  /** Includes shoot-outs lost. */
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

/** Goals as they count, with the shoot-out winner's extra goal when the rules add one. */
type Played = {
  home: string;
  away: string;
  homeGoals: number;
  awayGoals: number;
  shootOutWinner: "home" | "away" | null;
};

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
  const shootOut = rules.shootOut ?? DEFAULT_SHOOT_OUT_RULES;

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
    const shootOutWinner = f.result.shootOutWinner ?? null;
    if (shootOutWinner && homeGoals !== awayGoals) {
      throw new Error("Only a level match goes to a shoot-out.");
    }
    const extra = shootOutWinner && shootOut.winnerGoal ? 1 : 0;
    played.push({
      home: f.homeTeamId,
      away: f.awayTeamId,
      homeGoals: homeGoals + (shootOutWinner === "home" ? extra : 0),
      awayGoals: awayGoals + (shootOutWinner === "away" ? extra : 0),
      shootOutWinner,
    });
  }

  /** Won and lost include shoot-outs; the shoot-out counts say how many, for points. */
  type Tally = Record_ & { shootOutsWon: number; shootOutsLost: number };
  const recordOf = (teamId: string, among: ReadonlySet<string> | null): Tally => {
    const r: Tally = {
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      shootOutsWon: 0,
      shootOutsLost: 0,
    };
    for (const m of played) {
      if (among && !(among.has(m.home) && among.has(m.away))) continue;
      const side = m.home === teamId ? "home" : m.away === teamId ? "away" : null;
      if (!side) continue;
      const scored = side === "home" ? m.homeGoals : m.awayGoals;
      const conceded = side === "home" ? m.awayGoals : m.homeGoals;
      r.played += 1;
      r.goalsFor += scored;
      r.goalsAgainst += conceded;
      if (m.shootOutWinner === side) {
        r.won += 1;
        r.shootOutsWon += 1;
      } else if (m.shootOutWinner) {
        r.lost += 1;
        r.shootOutsLost += 1;
      } else if (scored > conceded) r.won += 1;
      else if (scored === conceded) r.drawn += 1;
      else r.lost += 1;
    }
    return r;
  };
  const pointsOf = (r: Tally) =>
    (r.won - r.shootOutsWon) * rules.points.win +
    r.shootOutsWon * shootOut.win +
    r.drawn * rules.points.draw +
    (r.lost - r.shootOutsLost) * rules.points.loss +
    r.shootOutsLost * shootOut.loss;
  const overall = new Map(teamIds.map((id) => [id, recordOf(id, null)]));
  const overallOf = (id: string): Tally => overall.get(id) ?? recordOf(id, null);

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
        played: r.played,
        won: r.won,
        drawn: r.drawn,
        lost: r.lost,
        goalsFor: r.goalsFor,
        goalsAgainst: r.goalsAgainst,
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
