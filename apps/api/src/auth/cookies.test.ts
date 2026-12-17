import { describe, expect, it } from "vitest";
import { parseCookies } from "./cookies.js";

describe("parseCookies", () => {
  it("reads name=value pairs", () => {
    const cookies = parseCookies("sid=abc; theme=dark");
    expect(cookies.get("sid")).toBe("abc");
    expect(cookies.get("theme")).toBe("dark");
  });

  it("handles a missing header, quotes, encoding and junk", () => {
    expect(parseCookies(undefined).size).toBe(0);
    expect(parseCookies('a="x y"').get("a")).toBe("x y");
    expect(parseCookies("a=%20b").get("a")).toBe(" b");
    expect(parseCookies("=x; ; noequals; bad=%E0%A4%A").size).toBe(0);
  });

  it("keeps the first value when a name repeats", () => {
    expect(parseCookies("sid=first; sid=second").get("sid")).toBe("first");
  });
});
