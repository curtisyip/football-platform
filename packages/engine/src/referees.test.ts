import { describe, expect, it } from "vitest";
import { refereeClashes, type RefereeMatch } from "./referees.js";

const MIN = 60_000;
const m = (fixtureId: string, start: number | null, refereeId = "r1"): RefereeMatch => ({
  fixtureId,
  label: `M${fixtureId}`,
  refereeId,
  refereeName: refereeId === "r1" ? "Rae Ref" : "Other Ref",
  start: start === null ? null : start * MIN,
});
const fmt = (ms: number) => `${ms / MIN}m`;

describe("refereeClashes (R2; decision 0018)", () => {
  it("finds overlapping matches for one referee", () => {
    expect(refereeClashes([m("1", 0), m("2", 20)], 30, fmt)).toEqual([
      {
        refereeId: "r1",
        fixtureIds: ["1", "2"],
        message: "Rae Ref is appointed to M1 at 0m and M2 at 20m, which overlap.",
      },
    ]);
  });

  it("allows back-to-back matches and matches without a time", () => {
    expect(refereeClashes([m("1", 0), m("2", 30), m("3", null), m("4", null)], 30, fmt)).toEqual(
      [],
    );
  });

  it("never pairs two different referees", () => {
    expect(refereeClashes([m("1", 0, "r1"), m("2", 0, "r2")], 30, fmt)).toEqual([]);
  });

  it("reports every overlapping pair, in kick-off order", () => {
    const clashes = refereeClashes([m("3", 40), m("1", 0), m("2", 15)], 30, fmt);
    expect(clashes.map((c) => c.fixtureIds)).toEqual([
      ["1", "2"],
      ["2", "3"],
    ]);
  });
});
