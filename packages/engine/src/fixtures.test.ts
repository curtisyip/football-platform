import { describe, expect, it } from "vitest";
import {
  drawLockProblems,
  generatePoolFixtures,
  roundRobin,
  type PoolForFixtures,
} from "./fixtures.js";

const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

describe("roundRobin (E1)", () => {
  it("gives the conventional order for a pool of 4", () => {
    expect(roundRobin(4).map((p) => `R${p.round} ${p.home}v${p.away}`)).toEqual([
      "R1 1v2",
      "R1 3v4",
      "R2 1v3",
      "R2 2v4",
      "R3 1v4",
      "R3 2v3",
    ]);
  });

  for (let n = 2; n <= 12; n++) {
    it(`pairs every team with every other exactly once, at most once per round (${n} teams)`, () => {
      const pairings = roundRobin(n);
      expect(pairings).toHaveLength((n * (n - 1)) / 2);

      const pairs = new Set(pairings.map((p) => pairKey(p.home, p.away)));
      expect(pairs.size).toBe(pairings.length);
      for (const p of pairings) {
        expect(p.home).not.toBe(p.away);
        expect(p.home).toBeLessThan(p.away);
        expect(p.home).toBeGreaterThanOrEqual(1);
        expect(p.away).toBeLessThanOrEqual(n);
      }

      const rounds = n % 2 === 0 ? n - 1 : n;
      expect(Math.max(...pairings.map((p) => p.round))).toBe(rounds);
      for (let r = 1; r <= rounds; r++) {
        const teams = pairings.filter((p) => p.round === r).flatMap((p) => [p.home, p.away]);
        expect(new Set(teams).size).toBe(teams.length);
        // Everyone plays each round, except one bye when the count is odd.
        expect(teams.length).toBe(n % 2 === 0 ? n : n - 1);
      }
    });
  }

  it("is the same every time", () => {
    expect(roundRobin(6)).toEqual(roundRobin(6));
  });

  it("refuses fewer than 2 teams", () => {
    expect(() => roundRobin(1)).toThrow(/at least 2 teams/);
    expect(() => roundRobin(2.5)).toThrow();
  });
});

const pool = (name: string, ids: string[]): PoolForFixtures => ({
  poolId: `pool-${name}`,
  poolName: name,
  teams: ids.map((teamId, i) => ({ teamId, position: i + 1 })),
});

describe("generatePoolFixtures (E1)", () => {
  const pools = [
    pool("A", ["a1", "a2", "a3", "a4"]),
    pool("B", ["b1", "b2", "b3", "b4"]),
    pool("C", ["c1", "c2", "c3", "c4"]),
    pool("D", ["d1", "d2", "d3", "d4"]),
  ];

  it("makes 6 fixtures per pool and 24 for the MVP format", () => {
    const fixtures = generatePoolFixtures(pools);
    expect(fixtures).toHaveLength(24);
    for (const p of pools) expect(fixtures.filter((f) => f.poolId === p.poolId)).toHaveLength(6);
  });

  it("numbers fixtures round by round across the pools, with labels", () => {
    const fixtures = generatePoolFixtures(pools);
    expect(fixtures.map((f) => f.sequence)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
    expect(fixtures.slice(0, 9).map((f) => `${f.label}: ${f.homeTeamId}v${f.awayTeamId}`)).toEqual([
      "Pool A, round 1: a1va2",
      "Pool A, round 1: a3va4",
      "Pool B, round 1: b1vb2",
      "Pool B, round 1: b3vb4",
      "Pool C, round 1: c1vc2",
      "Pool C, round 1: c3vc4",
      "Pool D, round 1: d1vd2",
      "Pool D, round 1: d3vd4",
      "Pool A, round 2: a1va3",
    ]);
  });

  it("pairs teams by draw position, not by list order", () => {
    const shuffled: PoolForFixtures = {
      poolId: "p",
      poolName: "A",
      teams: [
        { teamId: "fourth", position: 4 },
        { teamId: "first", position: 1 },
        { teamId: "third", position: 3 },
        { teamId: "second", position: 2 },
      ],
    };
    expect(generatePoolFixtures([shuffled])[0]).toMatchObject({
      homeTeamId: "first",
      awayTeamId: "second",
    });
  });

  it("only ever pairs teams of the same pool", () => {
    for (const f of generatePoolFixtures(pools)) {
      expect(f.homeTeamId[0]).toBe(f.awayTeamId[0]);
      expect(f.poolId).toBe(`pool-${f.homeTeamId[0]?.toUpperCase()}`);
    }
  });

  it("refuses gaps or repeats in draw positions", () => {
    const gap: PoolForFixtures = {
      poolId: "p",
      poolName: "A",
      teams: [
        { teamId: "x", position: 1 },
        { teamId: "y", position: 3 },
      ],
    };
    const repeat: PoolForFixtures = {
      poolId: "p",
      poolName: "B",
      teams: [
        { teamId: "x", position: 1 },
        { teamId: "y", position: 1 },
      ],
    };
    expect(() => generatePoolFixtures([gap])).toThrow("Pool A needs draw positions 1 to 2.");
    expect(() => generatePoolFixtures([repeat])).toThrow("Pool B needs draw positions 1 to 2.");
  });
});

describe("drawLockProblems (D4)", () => {
  it("is empty when every pool is full and every team is placed", () => {
    const full = ["A", "B", "C", "D"].map((poolName) => ({ poolName, teamCount: 4 }));
    expect(drawLockProblems(full, { min: 4, max: 4 }, 0)).toEqual([]);
  });

  it("lists short and overfull pools and unplaced teams", () => {
    expect(
      drawLockProblems(
        [
          { poolName: "A", teamCount: 4 },
          { poolName: "B", teamCount: 3 },
          { poolName: "C", teamCount: 0 },
        ],
        { min: 4, max: 4 },
        1,
      ),
    ).toEqual([
      "Pool B has 3 of 4 teams.",
      "Pool C has 0 of 4 teams.",
      "1 confirmed team is not in a pool.",
    ]);
    expect(drawLockProblems([], { min: 4, max: 4 }, 2)).toEqual([
      "2 confirmed teams are not in a pool.",
    ]);
  });

  it("takes one group of 3 to 16 (decision 0011)", () => {
    const group = (teamCount: number) =>
      drawLockProblems([{ poolName: "A", teamCount }], { min: 3, max: 16 }, 0);
    expect(group(3)).toEqual([]);
    expect(group(9)).toEqual([]);
    expect(group(16)).toEqual([]);
    expect(group(2)).toEqual(["Pool A has 2 teams; it needs 3 to 16."]);
    expect(group(17)).toEqual(["Pool A has 17 teams; it needs 3 to 16."]);
  });
});
