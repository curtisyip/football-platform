import { describe, expect, it } from "vitest";
import { ageGroupInputSchema } from "./age-groups.js";

describe("ageGroupInputSchema (B2, B4)", () => {
  it("defaults to a cap of 16 with standings shown", () => {
    expect(ageGroupInputSchema.parse({ name: " U10 " })).toEqual({
      name: "U10",
      teamCap: 16,
      standingsPublic: true,
      bornOnOrAfter: null,
    });
  });

  it("takes an optional born-on-or-after date (P3; decision 0018)", () => {
    expect(ageGroupInputSchema.parse({ name: "U9", bornOnOrAfter: "" }).bornOnOrAfter).toBeNull();
    expect(
      ageGroupInputSchema.parse({ name: "U9", bornOnOrAfter: "2018-01-01" }).bornOnOrAfter,
    ).toBe("2018-01-01");
    expect(ageGroupInputSchema.safeParse({ name: "U9", bornOnOrAfter: "1 Jan" }).success).toBe(
      false,
    );
  });

  it("accepts a cap typed into a form and rejects nonsense", () => {
    expect(ageGroupInputSchema.parse({ name: "U9", teamCap: "12" }).teamCap).toBe(12);
    expect(ageGroupInputSchema.safeParse({ name: "U9", teamCap: 0 }).success).toBe(false);
    expect(ageGroupInputSchema.safeParse({ name: "U9", teamCap: 2.5 }).success).toBe(false);
    expect(ageGroupInputSchema.safeParse({ name: "U9", teamCap: "lots" }).success).toBe(false);
  });
});
