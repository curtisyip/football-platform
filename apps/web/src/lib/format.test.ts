import { describe, expect, it } from "vitest";
import { formatDateRange } from "./format";

describe("formatDateRange", () => {
  it("shows one day or a range, without shifting the date by time zone", () => {
    expect(formatDateRange("2027-01-16", "2027-01-16")).toBe("Sat 16 Jan 2027");
    expect(formatDateRange("2027-01-16", "2027-01-17")).toBe("Sat 16 Jan 2027 – Sun 17 Jan 2027");
  });
});
