import { describe, expect, it } from "vitest";
import { newPasswordSchema, signInRequestSchema } from "./auth.js";

describe("signInRequestSchema", () => {
  it("trims and lower-cases the email", () => {
    expect(signInRequestSchema.parse({ email: "  Sam@Example.COM ", password: "x" })).toEqual({
      email: "sam@example.com",
      password: "x",
    });
  });

  it("rejects a malformed email and an empty password", () => {
    expect(signInRequestSchema.safeParse({ email: "nope", password: "x" }).success).toBe(false);
    expect(signInRequestSchema.safeParse({ email: "a@b.nz", password: "" }).success).toBe(false);
  });
});

describe("newPasswordSchema", () => {
  it("accepts 15 to 128 characters of anything", () => {
    expect(newPasswordSchema.safeParse("correct horse b").success).toBe(true);
    expect(newPasswordSchema.safeParse("x".repeat(128)).success).toBe(true);
  });

  it("rejects 14 or 129 characters", () => {
    expect(newPasswordSchema.safeParse("x".repeat(14)).success).toBe(false);
    expect(newPasswordSchema.safeParse("x".repeat(129)).success).toBe(false);
  });
});
