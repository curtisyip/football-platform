import { describe, expect, it } from "vitest";
import { isLiveDay, todayIn } from "./schedule";

const view = {
  tournament: { timeZone: "Pacific/Auckland", startDate: "2027-01-16", endDate: "2027-01-17" },
};

describe("live days (I2; decision 0015)", () => {
  it("reads today in the tournament's time zone", () => {
    // 11:30 UTC on 15 Jan is 00:30 on 16 Jan in New Zealand.
    expect(todayIn("Pacific/Auckland", new Date("2027-01-15T11:30:00Z"))).toBe("2027-01-16");
  });

  it("is on during the tournament's days only", () => {
    const at = (iso: string) => isLiveDay(view as never, new Date(iso));
    expect(at("2027-01-15T11:30:00Z")).toBe(true);
    expect(at("2027-01-17T10:00:00Z")).toBe(true);
    expect(at("2027-01-15T10:00:00Z")).toBe(false);
    expect(at("2027-01-17T11:30:00Z")).toBe(false);
  });
});
