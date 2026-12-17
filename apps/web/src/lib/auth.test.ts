import { describe, expect, it } from "vitest";
import { safeNextPath } from "./auth";

describe("safeNextPath", () => {
  it("keeps paths inside the app", () => {
    expect(safeNextPath("/tournaments/1?tab=teams")).toBe("/tournaments/1?tab=teams");
  });

  it("falls back to / for anything that could leave the app", () => {
    for (const next of [
      null,
      "",
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
    ]) {
      expect(safeNextPath(next)).toBe("/");
    }
  });
});
