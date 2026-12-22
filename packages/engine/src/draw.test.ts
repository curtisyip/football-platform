import { describe, expect, it } from "vitest";
import { proposeDraw, seededRandom, type DrawPool, type DrawTeam } from "./draw.js";

const pools4 = (size = 4): DrawPool[] =>
  ["A", "B", "C", "D"].map((name) => ({ name, capacity: size }));
const team = (n: number, seed: number | null = n): DrawTeam => ({
  id: `t${String(n).padStart(2, "0")}`,
  name: `Team ${String(n).padStart(2, "0")}`,
  seed,
});
const sixteen = (seeded = true) =>
  Array.from({ length: 16 }, (_, i) => team(i + 1, seeded ? i + 1 : null));

describe("seededRandom", () => {
  it("gives the same numbers for the same seed, and others for another", () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    const c = seededRandom(43);
    const run = (r: () => number) => Array.from({ length: 5 }, r);
    const first = run(a);
    expect(run(b)).toEqual(first);
    expect(run(c)).not.toEqual(first);
    expect(first.every((x) => x >= 0 && x < 1)).toBe(true);
  });
});

describe("proposeDraw (D2; decision 0013)", () => {
  it("reproduces the same draw from the same draw number", () => {
    expect(proposeDraw(sixteen(), pools4(), 1234)).toEqual(proposeDraw(sixteen(), pools4(), 1234));
  });

  it("does not depend on the order the teams are given in", () => {
    const reversed = [...sixteen()].reverse();
    expect(proposeDraw(reversed, pools4(), 77)).toEqual(proposeDraw(sixteen(), pools4(), 77));
  });

  it("gives other draws for other numbers", () => {
    const draws = new Set(
      [1, 2, 3, 4, 5].map((n) => JSON.stringify(proposeDraw(sixteen(), pools4(), n).placements)),
    );
    expect(draws.size).toBeGreaterThan(1);
  });

  it("puts one team from each pot in each pool: seeds 1-4 in pot 1, 5-8 in pot 2", () => {
    for (const n of [1, 99, 5000, 999_999]) {
      const { placements, problems } = proposeDraw(sixteen(), pools4(), n);
      expect(problems).toEqual([]);
      expect(placements).toHaveLength(16);
      for (const pool of ["A", "B", "C", "D"]) {
        const seeds = placements
          .filter((p) => p.poolName === pool)
          .map((p) => Number(p.teamId.slice(1)));
        expect(seeds).toHaveLength(4);
        // Position k holds a seed from pot k.
        seeds.forEach((seed, k) => {
          expect(Math.ceil(seed / 4)).toBe(k + 1);
        });
      }
      expect(placements.every((p) => p.position === p.pot)).toBe(true);
    }
  });

  it("falls back to a random draw without seeds, still filling every pool", () => {
    const { placements } = proposeDraw(sixteen(false), pools4(), 8);
    expect(new Set(placements.map((p) => p.teamId)).size).toBe(16);
    for (const pool of ["A", "B", "C", "D"]) {
      expect(placements.filter((p) => p.poolName === pool)).toHaveLength(4);
    }
  });

  it("draws unseeded teams after the seeded ones", () => {
    const teams = [team(1), team(2), team(3), team(4), ...[5, 6, 7, 8].map((n) => team(n, null))];
    const { placements } = proposeDraw(teams, pools4(), 3);
    const pot1 = placements.filter((p) => p.pot === 1).map((p) => p.teamId);
    expect(pot1.sort()).toEqual(["t01", "t02", "t03", "t04"]);
  });

  it("ranks by seed value, so gaps in the seeds do not matter", () => {
    const teams = [10, 20, 30, 40, 50, 60, 70, 80].map((s, i) => team(i + 1, s));
    const { placements } = proposeDraw(teams, pools4(2), 9);
    const pot1 = placements.filter((p) => p.pot === 1).map((p) => p.teamId);
    expect(pot1.sort()).toEqual(["t01", "t02", "t03", "t04"]);
  });

  it("orders teams sharing a seed at random, and says so", () => {
    const teams = [team(1, 1), team(2, 1), team(3, 2)];
    const { notes, placements } = proposeDraw(teams, [{ name: "A", capacity: 3 }], 5);
    expect(notes).toEqual([
      "Seed 1 is given to 2 teams (Team 01, Team 02); the draw orders them at random.",
    ]);
    expect(placements.map((p) => p.teamId).at(-1)).toBe("t03");
  });

  it("fills one group in seed order, positions following the seeds", () => {
    const teams = [team(3), team(1), team(2), team(4, null), team(5, null)];
    const { placements } = proposeDraw(teams, [{ name: "A", capacity: 6 }], 11);
    expect(placements.slice(0, 3).map((p) => p.teamId)).toEqual(["t01", "t02", "t03"]);
    expect(placements.map((p) => p.position)).toEqual([1, 2, 3, 4, 5]);
  });

  it("spreads fewer teams than places evenly, and respects groups of other sizes", () => {
    const pools: DrawPool[] = [
      { name: "A", capacity: 4 },
      { name: "B", capacity: 4 },
      { name: "C", capacity: 2 },
    ];
    const teams = Array.from({ length: 9 }, (_, i) => team(i + 1));
    const { placements } = proposeDraw(teams, pools, 21);
    const count = (pool: string) => placements.filter((p) => p.poolName === pool).length;
    expect(count("C")).toBe(2);
    expect(count("A") + count("B")).toBe(7);
    expect(Math.abs(count("A") - count("B"))).toBeLessThanOrEqual(1);
  });

  it("refuses more teams than the pools hold, no pools, no teams and a bad number", () => {
    expect(
      proposeDraw(
        Array.from({ length: 17 }, (_, i) => team(i + 1)),
        pools4(),
        1,
      ).problems,
    ).toEqual(["There are 17 teams, but the pools hold 16."]);
    expect(proposeDraw(sixteen(), [], 1).problems).toEqual(["There are no pools to draw into."]);
    expect(proposeDraw([], pools4(), 1).problems).toEqual([
      "There are no confirmed teams to draw.",
    ]);
    expect(proposeDraw(sixteen(), pools4(), 0).problems).toEqual([
      "The draw number must be a whole number from 1 to 999999.",
    ]);
    expect(proposeDraw(sixteen(), pools4(), 1.5).placements).toEqual([]);
  });
});
