import type { IncomingMessage, ServerResponse } from "node:http";
import { createServer } from "node:http";
import request from "supertest";
import { describe, expect, it } from "vitest";
import handler from "../src/serverless.js";

// The serverless entry point (decision 0002): one app per instance, original paths kept.

describe("the serverless entry point", () => {
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    handler(req, res).catch(() => {
      res.statusCode = 500;
      res.end();
    });
  });

  it("serves the API, public pages and static images from one started app", async () => {
    await request(server).get("/api/health").expect(200);
    await request(server).get("/t/0193f4a2-7c1e-7000-8000-0000000000aa").expect(404);
    await request(server).get("/static/og-default.png").expect(200);
  }, 30_000);

  it("leaves the organiser app to the CDN, even if WEB_APP_DIR is set", async () => {
    const res = await request(server).get("/").set("Accept", "text/html");
    expect(res.status).toBe(404);
    expect(res.text).not.toContain("<!doctype html>");
  });
});
