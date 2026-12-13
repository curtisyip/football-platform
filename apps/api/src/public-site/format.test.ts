import { describe, expect, it } from "vitest";
import { formatMatchTime, formatUpdatedAt } from "./format.js";

const NZ = "Pacific/Auckland";

describe("formatMatchTime", () => {
  it("uses New Zealand daylight time in summer (UTC+13)", () => {
    expect(formatMatchTime(new Date("2027-01-16T21:20:00Z"), NZ)).toBe("Sun 17 Jan, 10:20 am");
  });

  it("uses New Zealand standard time in winter (UTC+12)", () => {
    expect(formatMatchTime(new Date("2027-07-03T02:05:00Z"), NZ)).toBe("Sat 3 Jul, 2:05 pm");
  });
});

describe("formatUpdatedAt", () => {
  it("includes the zone abbreviation so a stale copy is unambiguous", () => {
    expect(formatUpdatedAt(new Date("2026-12-13T03:39:00Z"), NZ)).toBe("13 Dec, 4:39 pm NZDT");
    expect(formatUpdatedAt(new Date("2027-07-03T02:05:00Z"), NZ)).toBe("3 Jul, 2:05 pm NZST");
  });
});
