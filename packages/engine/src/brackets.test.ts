import { describe, expect, it } from "vitest";
import {
  DEFAULT_SEEDING_MAP,
  bracketCascade,
  compareBrackets,
  describeSource,
  finalPlacings,
  GROUP_FINAL_CODE,
  formatSource,
  generateBracketFixtures,
  knockoutResultProblems,
  knockoutWinner,
  parseSource,
  resolveBracket,
  seedingMapProblems,
  type BracketFixtureState,
  type BracketFixtureTemplate,
  type CascadeFixture,
  type PoolPositions,
  type SeedingMap,
} from "./brackets.js";
import {
  GROUP_ROUND_ROBIN_FINAL,
  GROUP_ROUND_ROBIN_PLACINGS,
  POOLS_4X4_CUP8_PLATE8,
} from "./formats.js";

const FORMAT = POOLS_4X4_CUP8_PLATE8;
const templates = generateBracketFixtures(FORMAT, DEFAULT_SEEDING_MAP, 25);

/** Pools A to D with teams "A1".."D4" finishing in draw order, all complete. */
function finishedPools(overrides: Partial<Record<string, PoolPositions>> = {}): PoolPositions[] {
  return FORMAT.poolNames.map(
    (name) =>
      overrides[name] ?? {
        poolName: name,
        complete: true,
        rows: [1, 2, 3, 4].map((p) => ({ teamId: `${name}${p}`, position: p, tied: false })),
      },
  );
}

type Results = Record<string, "home" | "away">;

/** Fixture states with results for the teams resolved so far, the given winners. */
function playThrough(pools: PoolPositions[], winners: Results): CascadeFixture[] {
  let states: CascadeFixture[] = templates.map((t) => ({
    code: t.code,
    home: t.home,
    away: t.away,
    result: null,
    started: false,
  }));
  // Enter round by round, so each result is for the teams then in the fixture.
  for (const round of [1, 2, 3]) {
    const resolved = resolveBracket(pools, states);
    states = states.map((s) => {
      const t = templates.find((x) => x.code === s.code) as BracketFixtureTemplate;
      const r = resolved.get(s.code);
      const w = winners[s.code];
      if (t.round !== round || !w || !r?.homeTeamId || !r.awayTeamId) return s;
      return { ...s, result: { winner: w, homeTeamId: r.homeTeamId, awayTeamId: r.awayTeamId } };
    });
  }
  return states;
}

const allHome: Results = Object.fromEntries(templates.map((t) => [t.code, "home" as const]));

describe("sources", () => {
  it("round-trips through text and reads in words", () => {
    for (const text of ["A1", "D4", "W CUP-QF1", "L PLATE-SF2"]) {
      expect(formatSource(parseSource(text))).toBe(text);
    }
    expect(() => parseSource("first in A")).toThrow("Not a bracket side");
    const label = (code: string) => (code === "CUP-QF1" ? "Cup QF1" : code);
    expect(describeSource(parseSource("B2"), label)).toBe("2nd in Pool B");
    expect(describeSource(parseSource("W CUP-QF1"), label)).toBe("Winner Cup QF1");
    expect(describeSource(parseSource("L CUP-QF1"), label)).toBe("Loser Cup QF1");
  });
});

describe("seeding map (E5)", () => {
  it("accepts the default", () => {
    expect(seedingMapProblems(DEFAULT_SEEDING_MAP, FORMAT)).toEqual([]);
  });

  it("explains a map that cannot be used", () => {
    const swapped: SeedingMap = {
      cup: [
        ["A1", "A3"],
        ["C1", "D2"],
        ["B1", "A2"],
        ["D1", "C2"],
      ],
      plate: [
        ["B2", "B4"],
        ["C3", "D4"],
        ["B3", "A4"],
        ["D3", "C4"],
      ],
    };
    expect(seedingMapProblems(swapped, FORMAT)).toEqual([
      "The Cup takes A1, A2, B1, B2, C1, C2, D1, D2; A3 cannot be used in it.",
      "The Plate takes A3, A4, B3, B4, C3, C4, D3, D4; B2 cannot be used in it.",
    ]);
    const repeated: SeedingMap = {
      ...DEFAULT_SEEDING_MAP,
      cup: [
        ["A1", "B2"],
        ["C1", "D2"],
        ["B1", "A1"],
        ["D1", "C2"],
      ],
    };
    expect(seedingMapProblems(repeated, FORMAT)).toEqual(["A1 appears more than once in the Cup."]);
    expect(seedingMapProblems({ ...DEFAULT_SEEDING_MAP, plate: [] }, FORMAT)).toEqual([
      "The Plate needs 4 quarter-finals.",
    ]);
  });
});

describe("bracket generation (E2)", () => {
  it("makes 12 fixtures per bracket with placement matches, after the pool fixtures", () => {
    expect(templates).toHaveLength(24);
    expect(templates.map((t) => t.sequence)).toEqual(templates.map((_, i) => 25 + i));
    expect(new Set(templates.map((t) => t.code)).size).toBe(24);
    expect(templates.slice(0, 8).map((t) => t.label)).toEqual([
      "Cup QF1",
      "Cup QF2",
      "Cup QF3",
      "Cup QF4",
      "Plate QF1",
      "Plate QF2",
      "Plate QF3",
      "Plate QF4",
    ]);
    expect(
      templates.filter((t) => t.round === 3 && t.bracket === "CUP").map((t) => t.label),
    ).toEqual(["Cup final", "Cup 3rd place", "Cup 5th place", "Cup 7th place"]);
    const qf1 = templates[0];
    expect(qf1 && [formatSource(qf1.home), formatSource(qf1.away)]).toEqual(["A1", "B2"]);
    const final = templates.find((t) => t.code === "PLATE-F");
    expect(final && [formatSource(final.home), formatSource(final.away)]).toEqual([
      "W PLATE-SF1",
      "W PLATE-SF2",
    ]);
  });

  it("uses every pool position exactly once across the two brackets", () => {
    const positions = templates
      .flatMap((t) => [t.home, t.away])
      .filter((s) => s.kind === "pool")
      .map(formatSource)
      .sort();
    expect(positions).toEqual(
      FORMAT.poolNames.flatMap((p) => [1, 2, 3, 4].map((n) => `${p}${n}`)).sort(),
    );
  });

  it("refuses a seeding map with problems", () => {
    expect(() => generateBracketFixtures(FORMAT, { ...DEFAULT_SEEDING_MAP, cup: [] }, 1)).toThrow(
      "The Cup needs 4 quarter-finals.",
    );
  });
});

describe("knockout results (G3)", () => {
  it("names the winner in normal time, after extra time, on penalties and by forfeit", () => {
    expect(
      knockoutWinner({ outcome: "played", homeGoals: 2, awayGoals: 1, decidedBy: "normal" }),
    ).toBe("home");
    expect(
      knockoutWinner({ outcome: "played", homeGoals: 1, awayGoals: 2, decidedBy: "extra-time" }),
    ).toBe("away");
    expect(
      knockoutWinner({
        outcome: "played",
        homeGoals: 1,
        awayGoals: 1,
        decidedBy: "penalties",
        homePenalties: 3,
        awayPenalties: 4,
      }),
    ).toBe("away");
    expect(
      knockoutWinner({ outcome: "forfeit", forfeitedBy: "home", homeGoals: 0, awayGoals: 3 }),
    ).toBe("away");
  });

  it("refuses a knockout result with no winner", () => {
    expect(
      knockoutResultProblems({
        outcome: "played",
        homeGoals: 1,
        awayGoals: 1,
        decidedBy: "normal",
      }),
    ).toEqual(["A knockout match needs a winner: record extra time or penalties."]);
    expect(
      knockoutResultProblems({
        outcome: "played",
        homeGoals: 1,
        awayGoals: 1,
        decidedBy: "extra-time",
      }),
    ).toEqual(["A knockout match needs a winner: record extra time or penalties."]);
    expect(
      knockoutResultProblems({
        outcome: "played",
        homeGoals: 2,
        awayGoals: 1,
        decidedBy: "penalties",
        homePenalties: 4,
        awayPenalties: 3,
      }),
    ).toEqual(["A match decided on penalties ends level before the shoot-out."]);
    expect(
      knockoutResultProblems({
        outcome: "played",
        homeGoals: 1,
        awayGoals: 1,
        decidedBy: "penalties",
      }),
    ).toEqual(["Enter the penalty shoot-out score."]);
    expect(
      knockoutResultProblems({
        outcome: "played",
        homeGoals: 0,
        awayGoals: 0,
        decidedBy: "penalties",
        homePenalties: 5,
        awayPenalties: 5,
      }),
    ).toEqual(["A penalty shoot-out cannot end level."]);
    expect(
      knockoutResultProblems({
        outcome: "played",
        homeGoals: 2,
        awayGoals: 0,
        decidedBy: "normal",
        homePenalties: 1,
        awayPenalties: 0,
      }),
    ).toEqual(["Penalties are recorded only for a match decided on penalties."]);
    expect(() => knockoutWinner({ outcome: "played", homeGoals: 0, awayGoals: 0 })).toThrow(
      "needs a winner",
    );
  });
});

describe("resolving placeholders (E3)", () => {
  it("leaves every side unknown while the pools are being played", () => {
    const pools = finishedPools().map((p) => ({ ...p, complete: false }));
    const resolved = resolveBracket(pools, playThrough(pools, {}));
    expect(
      [...resolved.values()].every((f) => f.homeTeamId === null && f.awayTeamId === null),
    ).toBe(true);
  });

  it("fills the quarter-finals of a pool once it is complete, and no others", () => {
    const pools = finishedPools().map((p) => (p.poolName === "A" ? p : { ...p, complete: false }));
    const resolved = resolveBracket(pools, playThrough(pools, {}));
    expect(resolved.get("CUP-QF1")).toMatchObject({ homeTeamId: "A1", awayTeamId: null });
    expect(resolved.get("CUP-QF3")).toMatchObject({ homeTeamId: null, awayTeamId: "A2" });
    expect(resolved.get("PLATE-QF3")).toMatchObject({ homeTeamId: null, awayTeamId: "A4" });
  });

  it("keeps a tied position unknown until the organiser decides it (H2)", () => {
    const tiedB: PoolPositions = {
      poolName: "B",
      complete: true,
      rows: [
        { teamId: "B1", position: 1, tied: false },
        { teamId: "B2", position: 2, tied: true },
        { teamId: "B3", position: 2, tied: true },
        { teamId: "B4", position: 4, tied: false },
      ],
    };
    const pools = finishedPools({ B: tiedB });
    const resolved = resolveBracket(pools, playThrough(pools, {}));
    expect(resolved.get("CUP-QF1")).toMatchObject({ homeTeamId: "A1", awayTeamId: null }); // B2
    expect(resolved.get("PLATE-QF3")).toMatchObject({ homeTeamId: null, awayTeamId: "A4" }); // B3
    expect(resolved.get("CUP-QF3")).toMatchObject({ homeTeamId: "B1", awayTeamId: "A2" });
    expect(resolved.get("PLATE-QF1")).toMatchObject({ homeTeamId: "A3", awayTeamId: "B4" });
  });

  it("follows winners and losers through to final placings 1 to 16", () => {
    const pools = finishedPools();
    const resolved = resolveBracket(pools, playThrough(pools, allHome));
    expect(resolved.get("CUP-SF1")).toMatchObject({ homeTeamId: "A1", awayTeamId: "C1" });
    expect(resolved.get("CUP-PSF2")).toMatchObject({ homeTeamId: "A2", awayTeamId: "C2" });
    expect(resolved.get("CUP-F")).toMatchObject({
      homeTeamId: "A1",
      awayTeamId: "B1",
      winnerTeamId: "A1",
    });
    expect(finalPlacings(resolved).map((p) => p.teamId)).toEqual([
      ...["A1", "B1", "C1", "D1", "B2", "A2", "D2", "C2"],
      ...["A3", "B3", "C3", "D3", "B4", "A4", "D4", "C4"],
    ]);
  });

  it("gives final placings only for matches with a standing result", () => {
    const pools = finishedPools();
    const { "CUP-F": _final, ...noFinal } = allHome;
    const placings = finalPlacings(resolveBracket(pools, playThrough(pools, noFinal)));
    expect(placings.slice(0, 3)).toEqual([
      { position: 1, teamId: null },
      { position: 2, teamId: null },
      { position: 3, teamId: "C1" },
    ]);
  });

  it("flags a result entered for other teams and does not pass it on", () => {
    const pools = finishedPools();
    const states = playThrough(pools, { "CUP-QF1": "home" }).map((s) =>
      s.code === "CUP-QF1" && s.result ? { ...s, result: { ...s.result, awayTeamId: "Z9" } } : s,
    );
    const resolved = resolveBracket(pools, states);
    expect(resolved.get("CUP-QF1")).toMatchObject({
      resultForOtherTeams: true,
      winnerTeamId: null,
    });
    expect(resolved.get("CUP-SF1")?.homeTeamId).toBeNull();
  });

  it("reports which slots a change moves", () => {
    const pools = finishedPools();
    const before = resolveBracket(pools, playThrough(pools, {}));
    const swappedA: PoolPositions = {
      poolName: "A",
      complete: true,
      rows: ["A2", "A1", "A3", "A4"].map((teamId, i) => ({ teamId, position: i + 1, tied: false })),
    };
    const after = resolveBracket(finishedPools({ A: swappedA }), playThrough(pools, {}));
    expect(compareBrackets(before, after)).toEqual([
      { code: "CUP-QF1", side: "home", before: "A1", after: "A2" },
      { code: "CUP-QF3", side: "away", before: "A2", after: "A1" },
    ]);
  });
});

describe("corrections that cascade (E3, E4)", () => {
  const pools = finishedPools();
  const swappedA = finishedPools({
    A: {
      poolName: "A",
      complete: true,
      rows: ["A2", "A1", "A3", "A4"].map((teamId, i) => ({ teamId, position: i + 1, tied: false })),
    },
  });

  it("clears nothing when the change leaves the bracket alone", () => {
    const fixtures = playThrough(pools, allHome);
    const outcome = bracketCascade({ pools, fixtures }, { pools, fixtures });
    expect(outcome).toMatchObject({ clearResults: [], undoKickOffs: [] });
  });

  it("clears a played quarter-final and everything that followed from it", () => {
    const fixtures = playThrough(pools, allHome);
    const outcome = bracketCascade({ pools, fixtures }, { pools: swappedA, fixtures });
    // A1 and A2 swap: Cup QF1 and QF3 had other teams, then SF1, SF2, PSF1, PSF2 and round 3.
    expect(outcome.clearResults.sort()).toEqual(
      [
        "CUP-QF1",
        "CUP-QF3",
        "CUP-SF1",
        "CUP-SF2",
        "CUP-PSF1",
        "CUP-PSF2",
        "CUP-F",
        "CUP-3RD",
        "CUP-5TH",
        "CUP-7TH",
      ].sort(),
    );
    expect(outcome.resolved.get("CUP-QF1")).toMatchObject({ homeTeamId: "A2", awayTeamId: "B2" });
    expect(outcome.resolved.get("CUP-SF1")?.homeTeamId).toBeNull();
    expect(outcome.resolved.get("PLATE-F")?.winnerTeamId).toBe("A3");
  });

  it("clears only what depends on a corrected knockout result", () => {
    const before = playThrough(pools, allHome);
    const after = before.map((f) =>
      f.code === "CUP-QF2" && f.result
        ? { ...f, result: { ...f.result, winner: "away" as const } }
        : f,
    );
    const outcome = bracketCascade({ pools, fixtures: before }, { pools, fixtures: after });
    // D2 now beats C1: SF1 (A1 v C1) and PSF1 (B2 v D2) had other teams, then F, 3RD, 5TH, 7TH.
    expect(outcome.clearResults.sort()).toEqual(
      ["CUP-SF1", "CUP-PSF1", "CUP-F", "CUP-3RD", "CUP-5TH", "CUP-7TH"].sort(),
    );
    expect(outcome.resolved.get("CUP-SF1")).toMatchObject({ homeTeamId: "A1", awayTeamId: "D2" });
  });

  it("undoes a kick-off whose teams change, and keeps one whose teams stay", () => {
    const before = playThrough(pools, {}).map((f) =>
      f.code === "CUP-QF1" || f.code === "CUP-QF2" ? { ...f, started: true } : f,
    );
    const outcome = bracketCascade(
      { pools, fixtures: before },
      { pools: swappedA, fixtures: before },
    );
    expect(outcome).toMatchObject({ clearResults: [], undoKickOffs: ["CUP-QF1"] });
  });

  it("clears results when a pool stops being complete", () => {
    const fixtures = playThrough(pools, { "PLATE-QF1": "home" });
    const reopened = pools.map((p) => (p.poolName === "C" ? { ...p, complete: false } : p));
    const outcome = bracketCascade({ pools, fixtures }, { pools: reopened, fixtures });
    expect(outcome.clearResults).toEqual([]); // Plate QF1 is A3 v B4: Pool C does not feed it
    const reopenedB = pools.map((p) => (p.poolName === "B" ? { ...p, complete: false } : p));
    expect(
      bracketCascade({ pools, fixtures }, { pools: reopenedB, fixtures }).clearResults,
    ).toEqual(["PLATE-QF1"]);
  });

  it("leaves alone a result that already did not stand", () => {
    const fixtures = playThrough(pools, { "CUP-QF1": "home" }).map((s) =>
      s.code === "CUP-QF1" && s.result ? { ...s, result: { ...s.result, awayTeamId: "Z9" } } : s,
    );
    expect(bracketCascade({ pools, fixtures }, { pools: swappedA, fixtures }).clearResults).toEqual(
      [],
    );
  });
});

describe("one group, then a final (decision 0011)", () => {
  const group = GROUP_ROUND_ROBIN_FINAL;
  const names = ["Gold", "FFC", "Ballers", "Project", "AIFC"];
  const pool = (complete: boolean, tiedFrom?: number): PoolPositions => ({
    poolName: "A",
    complete,
    rows: names.map((teamId, i) => ({
      teamId,
      position: tiedFrom !== undefined && i > tiedFrom ? tiedFrom + 1 : i + 1,
      tied: tiedFrom !== undefined && i >= tiedFrom,
    })),
  });
  const [final] = generateBracketFixtures(group, DEFAULT_SEEDING_MAP, 11);
  const played = (winner: "home" | "away" | null): BracketFixtureState[] => [
    {
      code: GROUP_FINAL_CODE,
      home: final?.home ?? { kind: "pool", poolName: "A", position: 1 },
      away: final?.away ?? { kind: "pool", poolName: "A", position: 2 },
      result: winner ? { winner, homeTeamId: "Gold", awayTeamId: "FFC" } : null,
    },
  ];

  it("has one fixture, 1st v 2nd in the group, numbered after the group games", () => {
    expect(generateBracketFixtures(group, DEFAULT_SEEDING_MAP, 11)).toEqual([
      {
        code: "CUP-F",
        bracket: "CUP",
        round: 1,
        sequence: 11,
        label: "Final",
        home: { kind: "pool", poolName: "A", position: 1 },
        away: { kind: "pool", poolName: "A", position: 2 },
      },
    ]);
  });

  it("knows the finalists only once the group is complete", () => {
    expect(resolveBracket([pool(false)], played(null)).get("CUP-F")).toMatchObject({
      homeTeamId: null,
      awayTeamId: null,
    });
    expect(resolveBracket([pool(true)], played(null)).get("CUP-F")).toMatchObject({
      homeTeamId: "Gold",
      awayTeamId: "FFC",
    });
  });

  it("places 1st and 2nd by the final and the rest by the group", () => {
    const placings = finalPlacings(resolveBracket([pool(true)], played("away")), group, [
      pool(true),
    ]);
    expect(placings).toEqual([
      { position: 1, teamId: "FFC" },
      { position: 2, teamId: "Gold" },
      { position: 3, teamId: "Ballers" },
      { position: 4, teamId: "Project" },
      { position: 5, teamId: "AIFC" },
    ]);
  });

  it("leaves places open until they are settled", () => {
    const unplayed = finalPlacings(resolveBracket([pool(true)], played(null)), group, [pool(true)]);
    expect(unplayed.slice(0, 3).map((p) => p.teamId)).toEqual([null, null, "Ballers"]);
    const tied = finalPlacings(resolveBracket([pool(true, 3)], played("home")), group, [
      pool(true, 3),
    ]);
    expect(tied.map((p) => p.teamId)).toEqual(["Gold", "FFC", "Ballers", null, null]);
    const incomplete = finalPlacings(resolveBracket([pool(false)], played(null)), group, [
      pool(false),
    ]);
    expect(incomplete.every((p) => p.teamId === null)).toBe(true);
  });
});

describe("one group, then placing matches (decision 0011)", () => {
  const format = GROUP_ROUND_ROBIN_PLACINGS;
  const teams = (n: number) => Array.from({ length: n }, (_, i) => `T${i + 1}`);
  const pool = (names: string[], complete = true): PoolPositions => ({
    poolName: "A",
    complete,
    rows: names.map((teamId, i) => ({ teamId, position: i + 1, tied: false })),
  });
  // The lower-placed team wins every placing match, so each pair swaps.
  const upsets = (n: number): BracketFixtureState[] =>
    generateBracketFixtures(format, DEFAULT_SEEDING_MAP, 29, n).map((t) => ({
      code: t.code,
      home: t.home,
      away: t.away,
      result: {
        winner: "away",
        homeTeamId: `T${t.home.kind === "pool" ? t.home.position : 0}`,
        awayTeamId: `T${t.away.kind === "pool" ? t.away.position : 0}`,
      },
    }));

  it("pairs neighbours in the table, 1st v 2nd down to 7th v 8th, for a group of 8", () => {
    const fixtures = generateBracketFixtures(format, DEFAULT_SEEDING_MAP, 29, 8);
    expect(
      fixtures.map((f) => [
        f.code,
        f.label,
        f.sequence,
        formatSource(f.home),
        formatSource(f.away),
      ]),
    ).toEqual([
      ["CUP-F", "Final", 29, "A1", "A2"],
      ["CUP-P3", "3rd place", 30, "A3", "A4"],
      ["CUP-P5", "5th place", 31, "A5", "A6"],
      ["CUP-P7", "7th place", 32, "A7", "A8"],
    ]);
    expect(fixtures.every((f) => f.bracket === "CUP" && f.round === 1)).toBe(true);
  });

  it("gives every team in a group of 8 eight games: 7 in the group and 1 placing match", () => {
    expect(generateBracketFixtures(format, DEFAULT_SEEDING_MAP, 1, 8)).toHaveLength(4);
  });

  it("leaves the last team of an odd group without a placing match", () => {
    const fixtures = generateBracketFixtures(format, DEFAULT_SEEDING_MAP, 1, 9);
    expect(fixtures.map((f) => f.code)).toEqual(["CUP-F", "CUP-P3", "CUP-P5", "CUP-P7"]);
    expect(generateBracketFixtures(format, DEFAULT_SEEDING_MAP, 1, 11).at(-1)?.label).toBe(
      "9th place",
    );
  });

  it("places each pair by its placing match", () => {
    const names = teams(8);
    const placings = finalPlacings(resolveBracket([pool(names)], upsets(8)), format, [pool(names)]);
    expect(placings.map((p) => p.teamId)).toEqual(["T2", "T1", "T4", "T3", "T6", "T5", "T8", "T7"]);
  });

  it("places the odd last team by the group, once the group is complete", () => {
    const names = teams(9);
    const done = finalPlacings(resolveBracket([pool(names)], upsets(9)), format, [pool(names)]);
    expect(done.at(-1)).toEqual({ position: 9, teamId: "T9" });
    const open = finalPlacings(resolveBracket([pool(names, false)], upsets(9)), format, [
      pool(names, false),
    ]);
    expect(open.every((p) => p.teamId === null)).toBe(true);
  });

  it("leaves a place open until its placing match has a result", () => {
    const names = teams(8);
    const states = upsets(8).map((f) => (f.code === "CUP-P5" ? { ...f, result: null } : f));
    const placings = finalPlacings(resolveBracket([pool(names)], states), format, [pool(names)]);
    expect(placings.map((p) => p.teamId)).toEqual(["T2", "T1", "T4", "T3", null, null, "T8", "T7"]);
  });
});
