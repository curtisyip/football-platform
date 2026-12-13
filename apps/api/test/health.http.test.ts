import { healthResponseSchema } from "@football/schemas";
import type { INestApplication } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/configure-app.js";
import { DATABASE_URL } from "../src/database/database.constants.js";

// Needs the local database (docker compose up -d) or DATABASE_URL in CI.
async function startApp(databaseUrl?: string): Promise<NestExpressApplication> {
  let builder = Test.createTestingModule({ imports: [AppModule] });
  if (databaseUrl) builder = builder.overrideProvider(DATABASE_URL).useValue(databaseUrl);
  const app = (await builder.compile()).createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  return app;
}

describe("GET /api/health", () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it("responds 200 and ok when the database is reachable", async () => {
    app = await startApp();
    const res = await request(app.getHttpServer()).get("/api/health").expect(200);
    expect(healthResponseSchema.parse(res.body)).toEqual({
      status: "ok",
      checks: { database: "ok" },
    });
  });

  it("responds 503 and degraded when the database is unreachable", async () => {
    app = await startApp("postgresql://nobody:nothing@127.0.0.1:1/none");
    const res = await request(app.getHttpServer()).get("/api/health").expect(503);
    expect(healthResponseSchema.parse(res.body)).toEqual({
      status: "degraded",
      checks: { database: "fail" },
    });
  });

  it("does not serve routes outside the /api prefix", async () => {
    app = await startApp();
    await request(app.getHttpServer()).get("/health").expect(404);
  });
});
