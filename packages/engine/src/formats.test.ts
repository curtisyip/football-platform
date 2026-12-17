import { describe, expect, it } from "vitest";
import { FORMATS, getFormat } from "./formats.js";

describe("age group formats (B2)", () => {
  it("has the MVP format: 16 teams in 4 pools of 4", () => {
    const format = getFormat("POOLS_4X4_CUP8_PLATE8");
    expect(format.poolNames).toEqual(["A", "B", "C", "D"]);
    expect(format.poolNames.length * format.poolSize).toBe(format.teamCount);
  });

  it("keeps every format internally consistent", () => {
    for (const format of Object.values(FORMATS)) {
      expect(format.poolNames.length * format.poolSize).toBe(format.teamCount);
      expect(new Set(format.poolNames).size).toBe(format.poolNames.length);
    }
  });

  it("refuses an unknown format", () => {
    expect(() => getFormat("ROUND_ROBIN_8")).toThrow(/Unknown age group format/);
  });
});
