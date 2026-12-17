import { describe, expect, it } from "vitest";
import { authConfigFromEnv } from "./auth.constants.js";

describe("authConfigFromEnv", () => {
  it("defaults to the Vite dev origin with a plain cookie", () => {
    expect(authConfigFromEnv({})).toEqual({
      appOrigin: "http://localhost:5173",
      secureCookies: false,
      cookieName: "sid",
    });
  });

  it("uses Secure __Host- cookies over HTTPS and normalises the origin", () => {
    expect(authConfigFromEnv({ APP_ORIGIN: "https://draw.example.nz/" })).toEqual({
      appOrigin: "https://draw.example.nz",
      secureCookies: true,
      cookieName: "__Host-sid",
    });
  });

  it("refuses to start in production without APP_ORIGIN", () => {
    expect(() => authConfigFromEnv({ NODE_ENV: "production" })).toThrow(/APP_ORIGIN/);
  });
});
