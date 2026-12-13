import { describe, expect, it } from "vitest";
import { ENGINE_PACKAGE } from "./index.js";

describe("engine package", () => {
  it("can be imported", () => {
    expect(ENGINE_PACKAGE).toBe("@football/engine");
  });
});
