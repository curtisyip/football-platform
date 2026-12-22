import { describe, expect, it } from "vitest";
import {
  compareStandings,
  computeStandings,
  DEFAULT_STANDINGS_RULES,
  HEAD_TO_HEAD_FIRST,
  poolResultProblems,
  standingsRulesProblems,
  TIEBREAKERS,
  type PoolFixtureResult,
  type StandingsRules,
} from "./standings.js";

const POOL = ["A", "B", "C", "D"];
const won = (home: string, away: string, homeGoals: number, awayGoals: number) =>
  ({
    homeTeamId: home,
    awayTeamId: away,
    result: { homeGoals, awayGoals },
  }) satisfies PoolFixtureResult;
const pending = (home: string, away: string): PoolFixtureResult => ({
  homeTeamId: home,
  awayTeamId: away,
  result: null,
});
// These tests exercise head-to-head first, the order they were written for.
const rules = (over: Partial<StandingsRules> = {}): StandingsRules => ({
  ...DEFAULT_STANDINGS_RULES,
  tiebreakers: [...HEAD_TO_HEAD_FIRST],
  ...over,
});
const table = (fixtures: PoolFixtureResult[], r: StandingsRules = rules(), decisions = []) =>
  computeStandings({ teamIds: POOL, fixtures, rules: r, decisions });
const order = (s: ReturnType<typeof table>) =>
  s.rows.map(
    (row) => `${row.position}${row.tied ? "=" : ""} ${row.teamId} ${row.separatedBy ?? "-"}`,
  );

describe("standings table (H1)", () => {
  // A: W W D = 7, GF 3 GA 0. B: L W D = 4, 5-5. C: D L D = 2, 3-4. D: D L D = 2, 2-4.
  // C and D drew each other, so head-to-head cannot split them; goal difference does.
  const fixtures = [
    won("A", "B", 2, 0),
    won("C", "D", 1, 1),
    won("A", "C", 1, 0),
    won("B", "D", 3, 1),
    won("A", "D", 0, 0),
    won("B", "C", 2, 2),
  ];

  it("counts played, won, drawn, lost, goals and points", () => {
    const s = table(fixtures);
    expect(
      s.rows.map((r) => [
        r.teamId,
        r.played,
        r.won,
        r.drawn,
        r.lost,
        r.goalsFor,
        r.goalsAgainst,
        r.goalDifference,
        r.points,
      ]),
    ).toEqual([
      ["A", 3, 2, 1, 0, 3, 0, 3, 7],
      ["B", 3, 1, 1, 1, 5, 5, 0, 4],
      ["C", 3, 0, 2, 1, 3, 4, -1, 2],
      ["D", 3, 0, 2, 1, 2, 4, -2, 2],
    ]);
    expect(s.complete).toBe(true);
    expect(s.unresolvedTies).toEqual([]);
  });

  it("says what separated each team", () => {
    expect(order(table(fixtures))).toEqual([
      "1 A points",
      "2 B points",
      "3 C goal-difference",
      "4 D goal-difference",
    ]);
  });

  it("uses the configured points (3/2/1 for participation)", () => {
    const s = table(fixtures, rules({ points: { win: 3, draw: 2, loss: 1 } }));
    expect(s.rows.map((r) => [r.teamId, r.points])).toEqual([
      ["A", 8],
      ["B", 6],
      ["C", 5],
      ["D", 5],
    ]);
  });

  it("ignores matches without a result and is not complete", () => {
    const s = table([won("A", "B", 1, 0), pending("C", "D")]);
    expect(s.complete).toBe(false);
    expect(s.rows.find((r) => r.teamId === "C")?.played).toBe(0);
    // B, C and D have 0 points and no matches among them; B's defeat puts it last on goal
    // difference, and nothing separates C from D.
    expect(order(s)).toEqual(["1 A points", "2= C -", "2= D -", "4 B goal-difference"]);
  });

  it("is not complete with no fixtures at all", () => {
    expect(table([]).complete).toBe(false);
  });

  it("gives the same table whatever order the fixtures come in", () => {
    expect(table([...fixtures].reverse())).toEqual(table(fixtures));
  });
});

describe("two teams level on points (H1)", () => {
  // A and B both 6 points. A beat B 1-0 but has the worse goal difference (+1 against +9).
  const fixtures = [
    won("A", "B", 1, 0),
    won("A", "D", 1, 0),
    won("C", "A", 1, 0),
    won("B", "C", 5, 0),
    won("B", "D", 5, 0),
    won("C", "D", 0, 0),
  ];

  it("puts head-to-head before goal difference by default", () => {
    expect(order(table(fixtures))).toEqual([
      "1 A h2h-points",
      "2 B h2h-points",
      "3 C points",
      "4 D points",
    ]);
  });

  it("follows a different configured order", () => {
    const s = table(fixtures, rules({ tiebreakers: ["goal-difference", "h2h-points"] }));
    expect(order(s)).toEqual([
      "1 B goal-difference",
      "2 A goal-difference",
      "3 C points",
      "4 D points",
    ]);
  });
});

describe("three teams level on points (H1, decision 0006 §2)", () => {
  // A, B and C each beat D and each won one of their games against each other:
  // A 2-0 B, B 3-0 C, C 2-1 A. Among the three: A +1 (GF 3), B +1 (GF 3), C -2.
  // Overall: A +2, B +5, C -1. Head-to-head points are 3 each, so they do not split them.
  const fixtures = [
    won("A", "B", 2, 0),
    won("B", "C", 3, 0),
    won("C", "A", 2, 1),
    won("A", "D", 1, 0),
    won("B", "D", 4, 0),
    won("C", "D", 1, 0),
  ];

  it("reapplies head-to-head to the two still level: A beat B", () => {
    expect(order(table(fixtures))).toEqual([
      "1 A h2h-points",
      "2 B h2h-points",
      "3 C h2h-goal-difference",
      "4 D points",
    ]);
  });

  it("without reapply, moves on to overall goal difference: B ahead of A", () => {
    expect(order(table(fixtures, rules({ reapplyHeadToHead: false })))).toEqual([
      "1 B goal-difference",
      "2 A goal-difference",
      "3 C h2h-goal-difference",
      "4 D points",
    ]);
  });

  it("uses only the matches among the tied teams for head-to-head", () => {
    // Head-to-head goals among A, B and C exclude the wins over D: A and B have 3 each.
    // Ranking by head-to-head goals scored alone leaves A and B level, then wins (2 each),
    // then fewest conceded overall: A conceded 2, B conceded 2: still level.
    const s = table(
      fixtures,
      rules({ tiebreakers: ["h2h-goals-for", "wins", "goals-against"], reapplyHeadToHead: false }),
    );
    expect(order(s)).toEqual(["1= A -", "1= B -", "3 C h2h-goals-for", "4 D points"]);
    expect(s.unresolvedTies).toEqual([["A", "B"]]);
  });
});

describe("ties no rule can break (H2)", () => {
  const allDrawn = [
    won("A", "B", 1, 1),
    won("C", "D", 1, 1),
    won("A", "C", 1, 1),
    won("B", "D", 1, 1),
    won("A", "D", 1, 1),
    won("B", "C", 1, 1),
  ];

  it("share a position and are reported, in draw order", () => {
    const s = table(allDrawn);
    expect(order(s)).toEqual(["1= A -", "1= B -", "1= C -", "1= D -"]);
    expect(s.unresolvedTies).toEqual([["A", "B", "C", "D"]]);
  });

  it("are settled by the organiser's decision for exactly those teams", () => {
    const s = computeStandings({
      teamIds: POOL,
      fixtures: allDrawn,
      rules: rules(),
      decisions: [{ order: ["C", "A", "D", "B"] }],
    });
    expect(order(s)).toEqual(["1 C manual", "2 A manual", "3 D manual", "4 B manual"]);
    expect(s.unresolvedTies).toEqual([]);
  });

  it("ignore a decision made for a different set of teams", () => {
    const s = computeStandings({
      teamIds: POOL,
      fixtures: allDrawn,
      rules: rules(),
      decisions: [{ order: ["C", "A", "D"] }],
    });
    expect(s.unresolvedTies).toEqual([["A", "B", "C", "D"]]);
  });

  it("leave the next position free after a shared one", () => {
    // A beats everyone 1-0. B and C draw 1-1 and both beat D 1-0: identical records.
    const s = table([
      won("A", "B", 1, 0),
      won("A", "C", 1, 0),
      won("A", "D", 1, 0),
      won("B", "C", 1, 1),
      won("B", "D", 1, 0),
      won("C", "D", 1, 0),
    ]);
    expect(order(s)).toEqual(["1 A points", "2= B -", "2= C -", "4 D points"]);
  });
});

describe("overall criteria", () => {
  // B and C level on 4 points after drawing 0-0; B scored more, C conceded fewer.
  const fixtures = [
    won("A", "B", 3, 2),
    won("A", "C", 1, 0),
    won("A", "D", 1, 0),
    won("B", "C", 0, 0),
    won("B", "D", 4, 2),
    won("C", "D", 1, 0),
  ];
  // B: L 2-3, D 0-0, W 4-2 = 4 points, GF 6 GA 5, one win. C: L 0-1, D 0-0, W 1-0 = 4 points,
  // GF 1 GA 1, one win.
  it("orders by goals scored, wins or fewest conceded as configured", () => {
    expect(order(table(fixtures, rules({ tiebreakers: ["goals-for"] })))[1]).toBe("2 B goals-for");
    expect(order(table(fixtures, rules({ tiebreakers: ["goals-against"] })))[1]).toBe(
      "2 C goals-against",
    );
    expect(order(table(fixtures, rules({ tiebreakers: ["wins"] })))).toContain("2= B -");
  });
});

describe("rule set checks (B3)", () => {
  it("accepts the defaults", () => {
    expect(standingsRulesProblems(DEFAULT_STANDINGS_RULES)).toEqual([]);
  });

  it("explains bad points and tiebreakers", () => {
    expect(standingsRulesProblems(rules({ points: { win: 1, draw: 1, loss: 0 } }))).toEqual([
      "A win must be worth more than a draw, and a draw at least as much as a loss.",
    ]);
    expect(standingsRulesProblems(rules({ points: { win: 3, draw: 1, loss: -1 } }))).toEqual([
      "Points must be whole numbers from 0 to 10.",
    ]);
    expect(standingsRulesProblems(rules({ tiebreakers: [] }))).toEqual([
      "Choose at least one tiebreaker.",
    ]);
    expect(standingsRulesProblems(rules({ tiebreakers: ["wins", "wins"] }))).toEqual([
      "Each tiebreaker can be used once.",
    ]);
  });

  it("refuses to compute with a bad rule set or bad fixtures", () => {
    expect(() => table([], rules({ tiebreakers: [] }))).toThrow("Choose at least one tiebreaker.");
    expect(() => table([won("A", "E", 1, 0)])).toThrow("outside the pool");
    expect(() => table([won("A", "B", -1, 0)])).toThrow("whole numbers");
    expect(() => computeStandings({ teamIds: ["A", "A"], fixtures: [], rules: rules() })).toThrow(
      "twice",
    );
  });
});

/** Small seeded generator (mulberry32), so the random checks repeat exactly. */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("invariants over 2,000 random pools (H3)", () => {
  const next = random(20261217);
  const goals = () => Math.floor(next() * next() * 6);
  const pairs = POOL.flatMap((a, i) => POOL.slice(i + 1).map((b) => [a, b] as const));
  const ruleSets: StandingsRules[] = [
    rules(),
    rules({ reapplyHeadToHead: false }),
    rules({ tiebreakers: ["goal-difference", "goals-for", "h2h-points"] }),
    rules({ points: { win: 2, draw: 1, loss: 0 }, tiebreakers: [...TIEBREAKERS] }),
  ];

  it("always gives a consistent table", () => {
    for (let i = 0; i < 2000; i++) {
      const fixtures = pairs.map(([a, b]) =>
        next() < 0.1 ? pending(a, b) : won(a, b, goals(), goals()),
      );
      const r = ruleSets[i % ruleSets.length] ?? rules();
      const s = table(fixtures, r);

      expect(s.rows.map((row) => row.teamId).sort()).toEqual(POOL);
      s.rows.forEach((row, index) => {
        const previous = s.rows[index - 1];
        if (!previous) return expect(row.position).toBe(1);
        expect(previous.points).toBeGreaterThanOrEqual(row.points);
        expect(row.position).toBe(
          row.tied && previous.tied && previous.position === row.position
            ? previous.position
            : index + 1,
        );
      });
      for (const tie of s.unresolvedTies) {
        const rows = tie.map((id) => s.rows.find((row) => row.teamId === id));
        const same = (f: (row: NonNullable<(typeof rows)[number]>) => number) =>
          new Set(rows.map((row) => (row ? f(row) : NaN))).size === 1;
        expect(same((row) => row.points)).toBe(true);
        if (r.tiebreakers.includes("goal-difference"))
          expect(same((row) => row.goalDifference)).toBe(true);
        if (r.tiebreakers.includes("goals-for")) expect(same((row) => row.goalsFor)).toBe(true);
      }
      expect(table([...fixtures].reverse(), r)).toEqual(s);
    }
  });

  it("puts the winner of the match between two teams level on points first (default rules)", () => {
    let checked = 0;
    for (let i = 0; i < 2000; i++) {
      const fixtures = pairs.map(([a, b]) => won(a, b, goals(), goals()));
      const s = table(fixtures);
      const byPoints = new Map<number, string[]>();
      for (const row of s.rows)
        byPoints.set(row.points, [...(byPoints.get(row.points) ?? []), row.teamId]);
      for (const level of byPoints.values()) {
        if (level.length !== 2) continue;
        const [x, y] = level as [string, string];
        const match = fixtures.find(
          (f) => [f.homeTeamId, f.awayTeamId].sort().join() === [x, y].sort().join(),
        );
        if (!match?.result || match.result.homeGoals === match.result.awayGoals) continue;
        const winner =
          match.result.homeGoals > match.result.awayGoals ? match.homeTeamId : match.awayTeamId;
        const position = (id: string) => s.rows.find((row) => row.teamId === id)?.position ?? 0;
        expect(position(winner)).toBeLessThan(position(winner === x ? y : x));
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
});

describe("shoot-outs in pool matches (decision 0011 §4)", () => {
  const shootOut = (home: string, away: string, goals: number, winner: "home" | "away") =>
    ({
      homeTeamId: home,
      awayTeamId: away,
      result: { homeGoals: goals, awayGoals: goals, shootOutWinner: winner },
    }) satisfies PoolFixtureResult;
  const row = (s: ReturnType<typeof table>, id: string) => s.rows.find((r) => r.teamId === id);

  it("scores the winner 3 and the loser 0 by default, as a win and a loss", () => {
    const s = table([shootOut("A", "B", 0, "away")]);
    expect(row(s, "B")).toMatchObject({ won: 1, drawn: 0, lost: 0, points: 3 });
    expect(row(s, "A")).toMatchObject({ won: 0, drawn: 0, lost: 1, points: 0 });
  });

  it("keeps the goals as played by default", () => {
    const s = table([shootOut("A", "B", 2, "home")]);
    expect(row(s, "A")).toMatchObject({ goalsFor: 2, goalsAgainst: 2, goalDifference: 0 });
    expect(row(s, "B")).toMatchObject({ goalsFor: 2, goalsAgainst: 2, goalDifference: 0 });
  });

  it("counts the winner one extra goal when the rules add one, as Cup Manager records it", () => {
    const r = rules({ shootOut: { win: 3, loss: 0, winnerGoal: true } });
    const s = table([shootOut("A", "B", 2, "home")], r);
    expect(row(s, "A")).toMatchObject({ goalsFor: 3, goalsAgainst: 2, goalDifference: 1 });
    expect(row(s, "B")).toMatchObject({ goalsFor: 2, goalsAgainst: 3, goalDifference: -1 });
  });

  it("scores shoot-outs by their own points, apart from wins in normal time", () => {
    const r = rules({ shootOut: { win: 2, loss: 1, winnerGoal: false } });
    const s = table([shootOut("A", "B", 1, "home"), won("A", "C", 1, 0), won("D", "B", 0, 0)], r);
    expect(row(s, "A")).toMatchObject({ won: 2, points: 2 + 3 });
    expect(row(s, "B")).toMatchObject({ lost: 1, drawn: 1, points: 1 + 1 });
  });

  it("counts a shoot-out in head-to-head points", () => {
    // A and B both beat C and D; A won their shoot-out, so head-to-head puts A first.
    const r = rules({ shootOut: { win: 3, loss: 0, winnerGoal: false } });
    const s = table(
      [
        shootOut("A", "B", 1, "home"),
        won("A", "C", 1, 0),
        won("A", "D", 1, 0),
        won("B", "C", 1, 0),
        won("B", "D", 1, 0),
        won("C", "D", 0, 0),
      ],
      r,
    );
    expect(order(s).slice(0, 2)).toEqual(["1 A points", "2 B points"]);
  });

  it("refuses a shoot-out after a match that was not level", () => {
    expect(() =>
      table([
        {
          homeTeamId: "A",
          awayTeamId: "B",
          result: { homeGoals: 1, awayGoals: 0, shootOutWinner: "away" },
        },
      ]),
    ).toThrow(/level/);
  });

  it("checks the shoot-out points", () => {
    expect(
      standingsRulesProblems(rules({ shootOut: { win: 1, loss: 1, winnerGoal: true } })),
    ).toEqual(["A shoot-out win must be worth more than a shoot-out loss."]);
    expect(
      standingsRulesProblems(rules({ shootOut: { win: 11, loss: 0, winnerGoal: true } })),
    ).toEqual(["Shoot-out points must be whole numbers from 0 to 10."]);
  });
});

describe("pool match scores (G3; decision 0011 §4)", () => {
  const score = (
    h: number,
    a: number,
    pens: [number, number] | null = null,
    extraTime = false,
  ) => ({
    homeGoals: h,
    awayGoals: a,
    extraTime,
    homePenalties: pens?.[0] ?? null,
    awayPenalties: pens?.[1] ?? null,
  });

  it("takes a plain score, level or not, without shoot-outs", () => {
    expect(poolResultProblems(score(1, 1), false)).toEqual([]);
    expect(poolResultProblems(score(1, 1, [4, 3]), false)).toEqual([
      "Extra time and penalties are recorded only in knockout matches.",
    ]);
  });

  it("needs the shoot-out score for a level match with shoot-outs", () => {
    expect(poolResultProblems(score(2, 1), true)).toEqual([]);
    expect(poolResultProblems(score(1, 1, [4, 3]), true)).toEqual([]);
    expect(poolResultProblems(score(1, 1), true)).toEqual([
      "A level pool match goes to a shoot-out: enter the shoot-out score.",
    ]);
    expect(poolResultProblems(score(1, 1, [3, 3]), true)).toEqual([
      "A penalty shoot-out cannot end level.",
    ]);
    expect(poolResultProblems(score(2, 1, [4, 3]), true)).toEqual([
      "Only a level match goes to a shoot-out.",
    ]);
    expect(poolResultProblems(score(1, 1, [4, 3], true), true)).toEqual([
      "Pool matches have no extra time: a level match goes to a shoot-out.",
    ]);
  });
});

describe("compareStandings (G4)", () => {
  const base = [
    won("A", "B", 2, 0),
    won("C", "D", 1, 1),
    won("A", "C", 1, 0),
    won("B", "D", 3, 1),
    won("A", "D", 0, 0),
    won("B", "C", 2, 2),
  ];

  it("reports nothing when the table is the same", () => {
    const s = table(base);
    expect(compareStandings(s, table([...base].reverse()))).toEqual({
      changes: [],
      completeBefore: true,
      completeAfter: true,
    });
  });

  it("lists teams whose position, tie or points change, in the new order", () => {
    // Correcting A 2-0 B to B 2-0 A: B goes to 7 points and top; A drops to 4.
    const corrected = [won("A", "B", 0, 2), ...base.slice(1)];
    expect(compareStandings(table(base), table(corrected)).changes).toEqual([
      {
        teamId: "B",
        before: { position: 2, tied: false, points: 4 },
        after: { position: 1, tied: false, points: 7 },
      },
      {
        teamId: "A",
        before: { position: 1, tied: false, points: 7 },
        after: { position: 2, tied: false, points: 4 },
      },
    ]);
  });

  it("notices a pool becoming incomplete when a result is cleared", () => {
    const cleared = [pending("A", "B"), ...base.slice(1)];
    const diff = compareStandings(table(base), table(cleared));
    expect(diff.completeBefore).toBe(true);
    expect(diff.completeAfter).toBe(false);
  });

  it("refuses tables for different teams", () => {
    const other = computeStandings({ teamIds: ["A", "B", "C", "E"], fixtures: [], rules: rules() });
    expect(() => compareStandings(table(base), other)).toThrow("different teams");
  });
});
