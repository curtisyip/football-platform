import { describe, expect, it } from "vitest";
import { teamInputSchema } from "./teams.js";

const base = { name: "Eastern Suburbs U10", clubName: "Eastern Suburbs AFC" };

describe("teamInputSchema (C2, C3, C5)", () => {
  it("normalises blanks to null and lower-cases the contact email", () => {
    expect(
      teamInputSchema.parse({
        ...base,
        seed: "",
        contactName: " ",
        contactEmail: " Coach@Example.NZ ",
        contactPhone: "",
      }),
    ).toEqual({
      ...base,
      seed: null,
      contactName: null,
      contactEmail: "coach@example.nz",
      contactPhone: null,
    });
  });

  it("accepts a seed typed into a form and rejects nonsense", () => {
    expect(teamInputSchema.parse({ ...base, seed: "3" }).seed).toBe(3);
    expect(teamInputSchema.parse(base).seed).toBeNull();
    for (const seed of [0, -1, 1.5, "first"]) {
      expect(teamInputSchema.safeParse({ ...base, seed }).success).toBe(false);
    }
  });

  it("requires a team name and a club name, and a valid email if one is given", () => {
    expect(teamInputSchema.safeParse({ ...base, clubName: " " }).success).toBe(false);
    expect(teamInputSchema.safeParse({ ...base, name: "" }).success).toBe(false);
    expect(teamInputSchema.safeParse({ ...base, contactEmail: "not an email" }).success).toBe(
      false,
    );
  });

  it("has no player fields (C5)", () => {
    expect(Object.keys(teamInputSchema.shape)).toEqual([
      "name",
      "clubName",
      "seed",
      "contactName",
      "contactEmail",
      "contactPhone",
    ]);
  });
});
