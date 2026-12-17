import { describe, expect, it } from "vitest";
import { ageGroupInputSchema } from "./age-groups.js";

describe("ageGroupInputSchema (B2, B4)", () => {
  it("defaults to a cap of 16 with standings shown", () => {
    expect(ageGroupInputSchema.parse({ name: " U10 " })).toEqual({
      name: "U10",
      teamCap: 16,
      standingsPublic: true,
    });
  });

  it("accepts a cap typed into a form and rejects nonsense", () => {
    expect(ageGroupInputSchema.parse({ name: "U9", teamCap: "12" }).teamCap).toBe(12);
    expect(ageGroupInputSchema.safeParse({ name: "U9", teamCap: 0 }).success).toBe(false);
    expect(ageGroupInputSchema.safeParse({ name: "U9", teamCap: 2.5 }).success).toBe(false);
    expect(ageGroupInputSchema.safeParse({ name: "U9", teamCap: "lots" }).success).toBe(false);
  });
});
