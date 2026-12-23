import { describe, expect, it } from "vitest";
import { squadWarnings, type SquadPlayer } from "./squads.js";

const player = (over: Partial<SquadPlayer> = {}): SquadPlayer => ({
  id: "p1",
  fullName: "Sam Lee",
  birthDate: "2016-03-01",
  passportNumber: "NZ123",
  passportExpiry: "2028-01-01",
  ...over,
});
const rules = { bornOnOrAfter: "2016-01-01", lastDay: "2027-01-21" };

describe("squadWarnings (P3; decision 0018)", () => {
  it("finds nothing for an eligible player with a valid passport", () => {
    expect(squadWarnings([player()], rules)).toEqual([]);
  });

  it("warns about a player born before the cut-off, but not one born on it", () => {
    expect(squadWarnings([player({ birthDate: "2015-12-31" })], rules)).toEqual([
      expect.objectContaining({ playerId: "p1", code: "born-too-early" }),
    ]);
    expect(squadWarnings([player({ birthDate: "2016-01-01" })], rules)).toEqual([]);
  });

  it("checks no birth date when the age group has no cut-off", () => {
    const old = player({ birthDate: "2001-01-01" });
    expect(squadWarnings([old], { ...rules, bornOnOrAfter: null })).toEqual([]);
  });

  it("warns about a missing passport, and one that expires before the last day", () => {
    const missing = player({ id: "a", passportNumber: null, passportExpiry: null });
    const expiring = player({ id: "b", passportExpiry: "2027-01-20" });
    const lastDay = player({ id: "c", passportExpiry: "2027-01-21" });
    expect(
      squadWarnings([missing, expiring, lastDay], rules).map((w) => [w.playerId, w.code]),
    ).toEqual([
      ["a", "no-passport"],
      ["b", "passport-expires"],
    ]);
  });

  it("accepts a passport with no expiry date", () => {
    expect(squadWarnings([player({ passportExpiry: null })], rules)).toEqual([]);
  });
});
