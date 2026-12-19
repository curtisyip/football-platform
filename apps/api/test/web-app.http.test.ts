import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/configure-app.js";

// The API serving the organiser app's build on one origin, for hosts that run only
// the API (decision 0002).

let app: NestExpressApplication;
let dir: string;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "web-app-"));
  mkdirSync(join(dir, "assets"));
  writeFileSync(join(dir, "index.html"), "<!doctype html><title>Organiser app</title>");
  writeFileSync(join(dir, "assets", "index-abc123.js"), "console.log(1)");
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app, dir);
  await app.init();
});

afterAll(async () => {
  await app.close();
  rmSync(dir, { recursive: true, force: true });
});

const get = (path: string) => request(app.getHttpServer()).get(path);

describe("the organiser app served by the API", () => {
  it("answers any app page with index.html, uncached, so the app's router takes over", async () => {
    for (const path of ["/", "/tournaments/0193f4a2-7c1e-7000-8000-0000000000aa/desk"]) {
      const res = await get(path).set("Accept", "text/html").expect(200);
      expect(res.text).toContain("<title>Organiser app</title>");
      expect(res.headers["cache-control"]).toBe("no-cache");
    }
  });

  it("caches the content-hashed build files for a year", async () => {
    const res = await get("/assets/index-abc123.js").expect(200);
    expect(res.headers["cache-control"]).toBe("public, max-age=31536000, immutable");
  });

  it("leaves the API, public pages and static images to the API", async () => {
    const api = await get("/api/no-such-route").set("Accept", "text/html").expect(404);
    expect(api.text).not.toContain("Organiser app");
    const page = await get("/t/0193f4a2-7c1e-7000-8000-0000000000aa").set("Accept", "text/html");
    expect(page.status).toBe(404);
    expect(page.text).not.toContain("Organiser app");
    await get("/static/og-default.png").expect(200);
    await get("/api/health").expect(200);
  });

  it("does not answer a missing build file with the app page", async () => {
    await get("/assets/missing.js").expect(404);
  });

  it("refuses to start when WEB_APP_DIR has no build", async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const other = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    expect(() => configureApp(other, join(dir, "nowhere"))).toThrow(/Run pnpm build first/);
    await other.close();
  });
});
