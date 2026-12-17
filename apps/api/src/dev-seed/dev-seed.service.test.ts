import { describe, expect, it } from "vitest";
import { snakePlacements } from "./dev-seed.service.js";
import { teamsFor } from "./seed-data.js";

describe("dev seed data (C6)", () => {
  it("has 16 teams per age group with one missing seed and unique names", () => {
    const teams = teamsFor("U10", 1);
    expect(teams).toHaveLength(16);
    expect(teams.filter((t) => t.seed === null)).toHaveLength(1);
    expect(new Set(teams.map((t) => t.name)).size).toBe(16);
    expect(
      teams.every((t) => t.contactEmail === null || t.contactEmail.endsWith("@example.test")),
    ).toBe(true);
  });
});

describe("snakePlacements", () => {
  it("snakes seeds across pools with unseeded teams last", () => {
    const teams = [...Array.from({ length: 15 }, (_, i) => ({ seed: i + 1 })), { seed: null }];
    const placed = snakePlacements(teams, 4);
    const pools = ["A", "B", "C", "D"].map((_, p) =>
      placed.filter((t) => t.poolIndex === p).map((t) => t.seed),
    );
    expect(pools).toEqual([
      [1, 8, 9, null],
      [2, 7, 10, 15],
      [3, 6, 11, 14],
      [4, 5, 12, 13],
    ]);
    expect(placed.filter((t) => t.poolIndex === 0).map((t) => t.position)).toEqual([1, 2, 3, 4]);
  });
});
