import { describe, expect, it } from "vitest";
import {
  describeKnockouts,
  describePoolSize,
  FORMATS,
  getFormat,
  isSingleGroup,
} from "./formats.js";

describe("age group formats (B2; decision 0011)", () => {
  it("has four pools of 4, then a Cup and a Plate", () => {
    const format = getFormat("POOLS_4X4_CUP8_PLATE8");
    expect(format.kind).toBe("pools-cup-plate");
    expect(format.poolNames).toEqual(["A", "B", "C", "D"]);
    expect(format.poolSize).toEqual({ min: 4, max: 4 });
    expect(format.bracketNames).toEqual({ CUP: "Cup", PLATE: "Plate" });
    expect(describePoolSize(format)).toBe("4");
  });

  it("has one group of 3 to 16, then a final", () => {
    const format = getFormat("GROUP_ROUND_ROBIN_FINAL");
    expect(format.kind).toBe("group-final");
    expect(format.poolNames).toEqual(["A"]);
    expect(format.poolSize).toEqual({ min: 3, max: 16 });
    expect(format.bracketNames).toEqual({ CUP: "Final" });
    expect(describePoolSize(format)).toBe("3 to 16");
  });

  it("has one group of 3 to 16, then placing matches", () => {
    const format = getFormat("GROUP_ROUND_ROBIN_PLACINGS");
    expect(format.kind).toBe("group-placings");
    expect(format.poolNames).toEqual(["A"]);
    expect(format.poolSize).toEqual({ min: 3, max: 16 });
    expect(format.bracketNames).toEqual({ CUP: "Placing matches" });
  });

  it("knows which formats are a single group", () => {
    expect(
      Object.values(FORMATS)
        .filter(isSingleGroup)
        .map((f) => f.id),
    ).toEqual(["GROUP_ROUND_ROBIN_FINAL", "GROUP_ROUND_ROBIN_PLACINGS"]);
  });

  it("names the knockouts in running text", () => {
    expect(Object.values(FORMATS).map(describeKnockouts)).toEqual([
      "the Cup and Plate",
      "the final",
      "the placing matches",
    ]);
  });

  it("keeps every format internally consistent", () => {
    for (const format of Object.values(FORMATS)) {
      expect(FORMATS[format.id]).toBe(format);
      expect(new Set(format.poolNames).size).toBe(format.poolNames.length);
      expect(format.poolSize.min).toBeGreaterThanOrEqual(2);
      expect(format.poolSize.min).toBeLessThanOrEqual(format.poolSize.max);
      expect(Object.keys(format.bracketNames).length).toBeGreaterThan(0);
    }
  });

  it("refuses an unknown format", () => {
    expect(() => getFormat("ROUND_ROBIN_8")).toThrow(/Unknown age group format/);
  });
});
