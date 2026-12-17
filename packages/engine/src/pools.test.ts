import { describe, expect, it } from "vitest";
import {
  findSameClubInPools,
  nextFreePosition,
  sameClubMessage,
  type PlacedTeam,
} from "./pools.js";

const t = (teamName: string, clubId: string, poolName: string | null): PlacedTeam => ({
  teamName,
  clubId,
  clubName: `Club ${clubId}`,
  poolName,
});

describe("findSameClubInPools (D3, rule 6)", () => {
  it("finds pools with two or more teams from one club", () => {
    const result = findSameClubInPools([
      t("Red", "x", "B"),
      t("Blue", "x", "B"),
      t("Green", "x", "C"),
      t("Solo", "y", "B"),
      t("One", "z", "A"),
      t("Two", "z", "A"),
      t("Three", "z", "A"),
    ]);
    expect(result).toEqual([
      { poolName: "A", clubName: "Club z", teamNames: ["One", "Three", "Two"] },
      { poolName: "B", clubName: "Club x", teamNames: ["Blue", "Red"] },
    ]);
    expect(sameClubMessage(result[1]!)).toBe("Pool B has 2 Club x teams: Blue, Red.");
  });

  it("ignores teams not yet in a pool, and clubs spread across pools", () => {
    expect(
      findSameClubInPools([t("Red", "x", null), t("Blue", "x", null), t("Green", "x", "A")]),
    ).toEqual([]);
    expect(findSameClubInPools([t("Red", "x", "A"), t("Blue", "x", "B")])).toEqual([]);
  });

  it("compares clubs by id, not by name", () => {
    const sameName = [
      { teamName: "Red", clubId: "1", clubName: "Eastern", poolName: "A" },
      { teamName: "Blue", clubId: "2", clubName: "Eastern", poolName: "A" },
    ];
    expect(findSameClubInPools(sameName)).toEqual([]);
  });
});

describe("nextFreePosition", () => {
  it("fills the lowest gap, and reports a full pool", () => {
    expect(nextFreePosition([], 4)).toBe(1);
    expect(nextFreePosition([1, 2, 4], 4)).toBe(3);
    expect(nextFreePosition([null, 1], 4)).toBe(2);
    expect(nextFreePosition([1, 2, 3, 4], 4)).toBeNull();
  });
});
