import { describe, expect, it } from "vitest";
import { publicInfoSchema, tournamentDetailsInputSchema, venueInputSchema } from "./tournaments.js";

const valid = { name: " Elite Cup ", startDate: "2027-01-16", endDate: "2027-01-17" };

describe("tournamentDetailsInputSchema (B1)", () => {
  it("trims the name and defaults the time zone to Pacific/Auckland", () => {
    expect(tournamentDetailsInputSchema.parse(valid)).toEqual({
      name: "Elite Cup",
      startDate: "2027-01-16",
      endDate: "2027-01-17",
      timeZone: "Pacific/Auckland",
    });
  });

  it("allows a one-day tournament and rejects one that ends before it starts", () => {
    expect(
      tournamentDetailsInputSchema.safeParse({ ...valid, endDate: "2027-01-16" }).success,
    ).toBe(true);
    const result = tournamentDetailsInputSchema.safeParse({ ...valid, endDate: "2027-01-15" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["endDate"]);
  });

  it("rejects bad dates, blank names and unknown time zones", () => {
    expect(
      tournamentDetailsInputSchema.safeParse({ ...valid, startDate: "16/01/2027" }).success,
    ).toBe(false);
    expect(
      tournamentDetailsInputSchema.safeParse({ ...valid, startDate: "2027-02-30" }).success,
    ).toBe(false);
    expect(tournamentDetailsInputSchema.safeParse({ ...valid, name: "   " }).success).toBe(false);
    expect(
      tournamentDetailsInputSchema.safeParse({ ...valid, timeZone: "Mars/Olympus" }).success,
    ).toBe(false);
    expect(tournamentDetailsInputSchema.safeParse({ ...valid, timeZone: "NZ" }).success).toBe(
      false,
    );
  });
});

describe("venueInputSchema", () => {
  it("turns a blank address into null", () => {
    expect(venueInputSchema.parse({ name: "Park", address: "  " })).toEqual({
      name: "Park",
      address: null,
    });
    expect(venueInputSchema.parse({ name: "Park" })).toEqual({ name: "Park", address: null });
  });
});

describe("publicInfoSchema (decision 0017)", () => {
  it("turns blanks into null and keeps https links", () => {
    expect(
      publicInfoSchema.parse({
        heroImageUrl: " https://example.nz/hero.jpg ",
        heroVideoUrl: "",
        about: "  ",
        keyDates: "16 Jan: pools",
        contactName: "Sam Organiser",
        contactEmail: "",
      }),
    ).toEqual({
      theme: "forest",
      heroImageUrl: "https://example.nz/hero.jpg",
      heroVideoUrl: null,
      about: null,
      keyDates: "16 Jan: pools",
      contactName: "Sam Organiser",
      contactEmail: null,
      showScorers: false,
    });
  });

  it("refuses links that are not https, or carry quotes or spaces", () => {
    for (const heroImageUrl of [
      "http://example.nz/a.jpg",
      "javascript:alert(1)",
      'https://x.nz/a.jpg" onload="x',
      "https://x.nz/a b.jpg",
    ]) {
      expect(publicInfoSchema.safeParse({ heroImageUrl }).success).toBe(false);
    }
  });

  it("refuses a bad email and a two-line contact name", () => {
    expect(publicInfoSchema.safeParse({ contactEmail: "not an email" }).success).toBe(false);
    expect(publicInfoSchema.safeParse({ contactName: "A\nB" }).success).toBe(false);
  });
});
