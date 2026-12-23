import { describe, expect, it } from "vitest";
import { goalSchema, goalsInputSchema } from "./goals.js";

const P = "0193f4a2-7c1e-7000-8000-000000000301";

describe("goalSchema (J13)", () => {
  it("names a player for a player's goal only", () => {
    expect(goalSchema.parse({ side: "HOME", kind: "PLAYER", playerId: P }).playerId).toBe(P);
    expect(goalSchema.parse({ side: "AWAY", kind: "UNKNOWN" }).playerId).toBeNull();
    expect(goalSchema.safeParse({ side: "HOME", kind: "PLAYER" }).success).toBe(false);
    expect(goalSchema.safeParse({ side: "HOME", kind: "OWN_GOAL", playerId: P }).success).toBe(
      false,
    );
  });

  it("takes at most 99 goals", () => {
    const many = Array.from({ length: 100 }, () => ({ side: "HOME", kind: "UNKNOWN" }));
    expect(goalsInputSchema.safeParse({ goals: many }).success).toBe(false);
  });
});
