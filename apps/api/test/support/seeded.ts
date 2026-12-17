import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { tournamentDetailSchema, type TournamentDetail } from "@football/schemas";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { AppModule } from "../../src/app.module.js";
import { configureApp } from "../../src/configure-app.js";
import { PrismaService } from "../../src/database/prisma.service.js";
import { DevSeedModule } from "../../src/dev-seed/dev-seed.module.js";
import { DevSeedService } from "../../src/dev-seed/dev-seed.service.js";
import { SAME_ORIGIN } from "./app.js";

// Needs the local database (docker compose up -d) or DATABASE_URL in CI.

/**
 * Starts the app and loads the dev seed (C6) for a fresh organiser: U9 to U11 placed in
 * pools, U12 not placed. Returns a signed-in agent and the seeded tournament.
 */
export async function startSeeded() {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule, DevSeedModule],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app);
  await app.init();
  const email = `seeded-${randomUUID()}@example.test`;
  const password = "a long enough seeded test password";
  const summary = await app.get(DevSeedService).run({ email, password });
  const userId = (await app.get(PrismaService).user.findUniqueOrThrow({ where: { email } })).id;
  const agent = request.agent(app.getHttpServer());
  await agent.post("/api/auth/sign-in").set(SAME_ORIGIN).send({ email, password }).expect(200);
  const res = await agent.get(`/api/tournaments/${summary.tournamentId}`).expect(200);
  const tournament: TournamentDetail = tournamentDetailSchema.parse(res.body);
  const ageGroupUrl = (name: string) => {
    const ageGroup = tournament.ageGroups.find((a) => a.name === name);
    if (!ageGroup) throw new Error(`No age group ${name}`);
    return `/api/tournaments/${tournament.id}/age-groups/${ageGroup.id}`;
  };
  return { app, agent, userId, tournament, ageGroupUrl };
}
