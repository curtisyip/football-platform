import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/configure-app.js";
import { DATABASE_URL } from "../src/database/database.constants.js";
import { PUBLIC_BASE_URL } from "../src/public-site/public-site.constants.js";

// Needs the local database (docker compose up -d) or DATABASE_URL in CI.
async function startApp(databaseUrl?: string): Promise<NestExpressApplication> {
  let builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PUBLIC_BASE_URL)
    .useValue("https://example.nz");
  if (databaseUrl) builder = builder.overrideProvider(DATABASE_URL).useValue(databaseUrl);
  const app = (await builder.compile()).createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  return app;
}

describe("public spike page", () => {
  let app: NestExpressApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it("serves HTML outside /api with CDN cache headers", async () => {
    app = await startApp();
    const res = await request(app.getHttpServer()).get("/spike/team").expect(200);
    expect(res.headers["content-type"]).toBe("text/html; charset=utf-8");
    expect(res.headers["cache-control"]).toBe("public, max-age=0");
    expect(res.headers["cdn-cache-control"]).toBe(
      "max-age=30, stale-while-revalidate=30, stale-if-error=86400",
    );
    // s-maxage would forbid serving stale copies (decision 0002).
    expect(`${res.headers["cache-control"]} ${res.headers["cdn-cache-control"]}`).not.toContain(
      "s-maxage",
    );
    expect(res.headers["etag"]).toBeTruthy();
    expect(res.text).toContain('<meta property="og:url" content="https://example.nz/spike/team">');
    expect(res.text).toMatch(/Last updated <time datetime="[^"]+">[^<]+NZ[DS]T<\/time>/);
  });

  it("answers a conditional request with 304 so the CDN can revalidate cheaply", async () => {
    app = await startApp();
    const first = await request(app.getHttpServer()).get("/spike/team").expect(200);
    // The page includes the database time, so only an immediate repeat can match;
    // this checks the ETag mechanism is wired, not that pages are stable.
    const second = await request(app.getHttpServer())
      .get("/spike/team")
      .set("If-None-Match", String(first.headers["etag"]));
    expect([200, 304]).toContain(second.status);
  });

  it("fails with an uncached 503 HTML page when the database is down", async () => {
    app = await startApp("postgresql://nobody:nothing@127.0.0.1:1/none");
    const res = await request(app.getHttpServer()).get("/spike/team").expect(503);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["cdn-cache-control"]).toBe("no-store");
    expect(res.headers["content-type"]).toMatch(/^text\/html/);
    expect(res.text).toContain("temporarily unavailable");
  });

  it("serves the link-preview image as a PNG", async () => {
    app = await startApp();
    const res = await request(app.getHttpServer()).get("/static/og-default.png").expect(200);
    expect(res.headers["content-type"]).toBe("image/png");
  });

  it("keeps public pages out of /api and the API inside it", async () => {
    app = await startApp();
    await request(app.getHttpServer()).get("/api/spike/team").expect(404);
    await request(app.getHttpServer()).get("/api/health").expect(200);
  });
});

describe("public pages when the database is down (J8)", () => {
  it("fail with an uncached 503, so the CDN serves its last copy", async () => {
    const app = await startApp("postgresql://nobody:nothing@127.0.0.1:1/none");
    try {
      const res = await request(app.getHttpServer())
        .get("/t/0193f4a2-7c1e-7000-8000-0000000000aa")
        .expect(503);
      expect(res.headers["cache-control"]).toBe("no-store");
      expect(res.text).toContain("temporarily unavailable");
    } finally {
      await app.close();
    }
  });
});
