import { describe, expect, it } from "vitest";
import { healthResponseSchema } from "./health.js";

describe("healthResponseSchema", () => {
  it("accepts a valid health response", () => {
    expect(healthResponseSchema.parse({ status: "ok", checks: { database: "ok" } })).toEqual({
      status: "ok",
      checks: { database: "ok" },
    });
  });

  it("rejects an unknown status", () => {
    expect(healthResponseSchema.safeParse({ status: "up", checks: {} }).success).toBe(false);
  });
});
