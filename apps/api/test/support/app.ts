import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { CSRF_HEADER, CSRF_HEADER_VALUE, type UserRole } from "@football/schemas";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { AccountsService } from "../../src/accounts/accounts.service.js";
import { AppModule } from "../../src/app.module.js";
import { configureApp } from "../../src/configure-app.js";
import { PrismaService } from "../../src/database/prisma.service.js";

// Needs the local database (docker compose up -d) or DATABASE_URL in CI.

export const TEST_PASSWORD = "a long enough test password";

export async function startApp(): Promise<NestExpressApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app);
  await app.init();
  return app;
}

/** Headers a same-origin browser request from the organiser app carries. */
export const SAME_ORIGIN = {
  [CSRF_HEADER]: CSRF_HEADER_VALUE,
  "Sec-Fetch-Site": "same-origin",
  Origin: "http://localhost:5173",
};

/** Creates a uniquely named account; remove it with `deleteTestUsers`. */
export async function createTestUser(
  app: NestExpressApplication,
  role: UserRole = "ORGANISER",
): Promise<{ id: string; email: string }> {
  const email = `test-${randomUUID()}@example.test`;
  const user = await app
    .get(AccountsService)
    .create({ email, name: "Test User", role, password: TEST_PASSWORD }, { script: "test" });
  return { id: user.id, email };
}

/**
 * Removes test accounts and everything they own. Tests may delete audit entries;
 * the application never does.
 */
export async function deleteTestUsers(app: NestExpressApplication, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const prisma = app.get(PrismaService);
  await prisma.$transaction([
    prisma.auditEntry.deleteMany({
      where: {
        OR: [
          { actorUserId: { in: ids } },
          { tournament: { organiserId: { in: ids } } },
          { entityType: "user", entityId: { in: ids } },
        ],
      },
    }),
    prisma.tournament.deleteMany({ where: { organiserId: { in: ids } } }),
    prisma.club.deleteMany({ where: { organiserId: { in: ids } } }),
    prisma.user.deleteMany({ where: { id: { in: ids } } }),
  ]);
}

/** Signs in and returns an agent that keeps the session cookie. */
export async function signedInAgent(app: NestExpressApplication, email: string) {
  const agent = request.agent(app.getHttpServer());
  await agent
    .post("/api/auth/sign-in")
    .set(SAME_ORIGIN)
    .send({ email, password: TEST_PASSWORD })
    .expect(200);
  return agent;
}
