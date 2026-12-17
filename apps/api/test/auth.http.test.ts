import type { NestExpressApplication } from "@nestjs/platform-express";
import { currentUserSchema } from "@football/schemas";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SIGN_IN_FAILED_MESSAGE } from "../src/auth/auth.service.js";
import { hashSessionToken } from "../src/auth/session-token.js";
import { PrismaService } from "../src/database/prisma.service.js";
import {
  SAME_ORIGIN,
  TEST_PASSWORD,
  createTestUser,
  deleteTestUsers,
  signedInAgent,
  startApp,
} from "./support/app.js";

let app: NestExpressApplication;
let prisma: PrismaService;
const userIds: string[] = [];

beforeAll(async () => {
  app = await startApp();
  prisma = app.get(PrismaService);
});

afterAll(async () => {
  await deleteTestUsers(app, userIds);
  await app.close();
});

async function newUser(role: "ORGANISER" | "DESK" = "ORGANISER") {
  const user = await createTestUser(app, role);
  userIds.push(user.id);
  return user;
}

function sessionToken(setCookie: string[] | string | undefined): string {
  const header = [setCookie ?? []].flat().find((c) => c.startsWith("sid="));
  const token = header?.split(";")[0]?.slice("sid=".length);
  if (!token) throw new Error("No session cookie set");
  return token;
}

describe("sign-in (A1)", () => {
  it("signs in, sets a hardened session cookie and stores only the token's hash", async () => {
    const user = await newUser();
    const res = await request(app.getHttpServer())
      .post("/api/auth/sign-in")
      .set(SAME_ORIGIN)
      .send({ email: user.email.toUpperCase(), password: TEST_PASSWORD })
      .expect(200);

    expect(currentUserSchema.parse(res.body)).toMatchObject({
      email: user.email,
      role: "ORGANISER",
    });
    const cookie = [res.headers["set-cookie"] ?? []].flat().join("\n");
    expect(cookie).toMatch(/^sid=[A-Za-z0-9_-]{43};/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Path=\//);
    expect(cookie).toMatch(/Max-Age=2592000/);

    const token = sessionToken(res.headers["set-cookie"]);
    const stored = await prisma.session.findMany({ where: { userId: user.id } });
    expect(stored).toHaveLength(1);
    expect(stored[0]?.tokenHash).toBe(hashSessionToken(token));
    expect(stored[0]?.tokenHash).not.toContain(token);
  });

  it("gives the same message for a wrong password and an unknown email", async () => {
    const user = await newUser();
    const wrong = await request(app.getHttpServer())
      .post("/api/auth/sign-in")
      .set(SAME_ORIGIN)
      .send({ email: user.email, password: "not the right password" })
      .expect(401);
    const unknown = await request(app.getHttpServer())
      .post("/api/auth/sign-in")
      .set(SAME_ORIGIN)
      .send({ email: "nobody-here@example.test", password: "not the right password" })
      .expect(401);
    expect(wrong.body.message).toBe(SIGN_IN_FAILED_MESSAGE);
    expect(unknown.body.message).toBe(SIGN_IN_FAILED_MESSAGE);
    expect(wrong.headers["set-cookie"]).toBeUndefined();
  });

  it("rejects a malformed body with 400", async () => {
    await request(app.getHttpServer())
      .post("/api/auth/sign-in")
      .set(SAME_ORIGIN)
      .send({ email: "not-an-email" })
      .expect(400);
  });

  it("locks the account for 15 minutes after 10 failures, even for the right password", async () => {
    const user = await newUser();
    for (let i = 0; i < 10; i++) {
      await request(app.getHttpServer())
        .post("/api/auth/sign-in")
        .set(SAME_ORIGIN)
        .send({ email: user.email, password: `wrong password number ${i}` })
        .expect(401);
    }
    await request(app.getHttpServer())
      .post("/api/auth/sign-in")
      .set(SAME_ORIGIN)
      .send({ email: user.email, password: TEST_PASSWORD })
      .expect(429);

    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    const lockMinutes = ((row.lockedUntil?.getTime() ?? 0) - Date.now()) / 60_000;
    expect(lockMinutes).toBeGreaterThan(14);
    expect(lockMinutes).toBeLessThanOrEqual(15);
  }, 30_000);

  it("resets the failure count after a successful sign-in", async () => {
    const user = await newUser();
    await request(app.getHttpServer())
      .post("/api/auth/sign-in")
      .set(SAME_ORIGIN)
      .send({ email: user.email, password: "wrong password again" })
      .expect(401);
    await signedInAgent(app, user.email);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.failedSignInCount).toBe(0);
  });
});

describe("sessions (decision 0004 §3)", () => {
  it("returns the signed-in user from /api/auth/me", async () => {
    const user = await newUser("DESK");
    const agent = await signedInAgent(app, user.email);
    const res = await agent.get("/api/auth/me").expect(200);
    expect(res.body).toEqual({ id: user.id, email: user.email, name: "Test User", role: "DESK" });
  });

  it("requires a session on organiser routes, but not on health or public pages", async () => {
    const res = await request(app.getHttpServer()).get("/api/auth/me").expect(401);
    expect(res.body.message).toBe("Sign in to continue.");
    await request(app.getHttpServer()).get("/api/health").expect(200);
    await request(app.getHttpServer()).get("/spike/team").expect(200);
  });

  it("rejects an unknown token", async () => {
    await request(app.getHttpServer())
      .get("/api/auth/me")
      .set("Cookie", "sid=not-a-real-session-token")
      .expect(401);
  });

  it("ends a session after 7 days unused and deletes it", async () => {
    const user = await newUser();
    const agent = await signedInAgent(app, user.email);
    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 3600_000);
    await prisma.session.updateMany({
      where: { userId: user.id },
      data: { lastSeenAt: eightDaysAgo },
    });
    await agent.get("/api/auth/me").expect(401);
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
  });

  it("ends a session at its 30-day limit even if it is in use", async () => {
    const user = await newUser();
    const agent = await signedInAgent(app, user.email);
    await prisma.session.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await agent.get("/api/auth/me").expect(401);
  });

  it("updates last use at most every 5 minutes", async () => {
    const user = await newUser();
    const agent = await signedInAgent(app, user.email);
    const before = await prisma.session.findFirstOrThrow({ where: { userId: user.id } });
    await agent.get("/api/auth/me").expect(200);
    const unchanged = await prisma.session.findFirstOrThrow({ where: { userId: user.id } });
    expect(unchanged.lastSeenAt).toEqual(before.lastSeenAt);

    const sixMinutesAgo = new Date(Date.now() - 6 * 60_000);
    await prisma.session.updateMany({
      where: { userId: user.id },
      data: { lastSeenAt: sixMinutesAgo },
    });
    await agent.get("/api/auth/me").expect(200);
    const touched = await prisma.session.findFirstOrThrow({ where: { userId: user.id } });
    expect(touched.lastSeenAt.getTime()).toBeGreaterThan(Date.now() - 60_000);
  });

  it("signs out: deletes the session and clears the cookie", async () => {
    const user = await newUser();
    const agent = await signedInAgent(app, user.email);
    const res = await agent.post("/api/auth/sign-out").set(SAME_ORIGIN).expect(204);
    expect([res.headers["set-cookie"] ?? []].flat().join()).toMatch(
      /sid=;.*Expires=Thu, 01 Jan 1970/,
    );
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
    await agent.get("/api/auth/me").expect(401);
  });
});

describe("CSRF protection (decision 0004 §4)", () => {
  const signIn = (headers: Record<string, string>) =>
    request(app.getHttpServer())
      .post("/api/auth/sign-in")
      .set(headers)
      .send({ email: "nobody-here@example.test", password: "whatever it is" });

  it("refuses a state-changing request without the custom header", async () => {
    await signIn({ "Sec-Fetch-Site": "same-origin", Origin: SAME_ORIGIN.Origin }).expect(403);
  });

  it("refuses a request the browser marks as cross-site", async () => {
    await signIn({ ...SAME_ORIGIN, "Sec-Fetch-Site": "cross-site" }).expect(403);
    await signIn({ ...SAME_ORIGIN, "Sec-Fetch-Site": "same-site" }).expect(403);
  });

  it("refuses a request from another origin", async () => {
    await signIn({ ...SAME_ORIGIN, Origin: "https://evil.example" }).expect(403);
  });

  it("allows a non-browser client that sends the header but no origin information", async () => {
    await signIn({ "X-Requested-With": "football-app" }).expect(401);
  });

  it("refuses sign-out without the header, so another site cannot sign a user out", async () => {
    await request(app.getHttpServer()).post("/api/auth/sign-out").expect(403);
  });
});
