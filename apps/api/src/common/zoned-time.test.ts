import { describe, expect, it } from "vitest";
import { fromZoned, toZoned } from "./zoned-time.js";

const NZ = "Pacific/Auckland";

describe("zoned time (decision 0014)", () => {
  it("reads an instant as local date and time", () => {
    // 15 Feb 2026 is daylight time in New Zealand: UTC+13.
    expect(toZoned(new Date("2026-02-14T21:30:00Z"), NZ)).toEqual({
      date: "2026-02-15",
      time: "10:30",
    });
    // July is standard time: UTC+12.
    expect(toZoned(new Date("2026-07-04T22:00:00Z"), NZ)).toEqual({
      date: "2026-07-05",
      time: "10:00",
    });
  });

  it("turns a local date and time into the instant, both sides of daylight saving", () => {
    expect(fromZoned("2026-02-15", "10:30", NZ).toISOString()).toBe("2026-02-14T21:30:00.000Z");
    expect(fromZoned("2026-07-05", "10:00", NZ).toISOString()).toBe("2026-07-04T22:00:00.000Z");
    expect(fromZoned("2026-07-05", "00:15", "UTC").toISOString()).toBe("2026-07-05T00:15:00.000Z");
  });

  it("round-trips every quarter hour of a day", () => {
    for (let m = 0; m < 24 * 60; m += 15) {
      const time = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
      expect(toZoned(fromZoned("2026-03-01", time, NZ), NZ)).toEqual({ date: "2026-03-01", time });
    }
  });

  it("moves a time skipped by daylight saving forward, and takes the first of a repeated one", () => {
    // NZ clocks go from 02:00 to 03:00 on 27 Sep 2026, and from 03:00 back to 02:00 on 5 Apr 2026.
    expect(toZoned(fromZoned("2026-09-27", "02:30", NZ), NZ)).toEqual({
      date: "2026-09-27",
      time: "03:30",
    });
    expect(fromZoned("2026-04-05", "02:30", NZ).toISOString()).toBe("2026-04-04T13:30:00.000Z");
  });
});
