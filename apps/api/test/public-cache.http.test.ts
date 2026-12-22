import type { NestExpressApplication } from "@nestjs/platform-express";
import type { Agent } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaService } from "../src/database/prisma.service.js";
import { forgetLoadedTournaments, loadPublicTournament } from "../src/public-site/public-data.js";
import { SAME_ORIGIN, deleteTestUsers } from "./support/app.js";
import { startSeeded } from "./support/seeded.js";

let app: NestExpressApplication;
let agent: Agent;
let prisma: PrismaService;
let tournamentId: string;
const userIds: string[] = [];

beforeAll(async () => {
  const seeded = await startSeeded();
  app = seeded.app;
  agent = seeded.agent;
  tournamentId = seeded.tournament.id;
  userIds.push(seeded.userId);
  prisma = app.get(PrismaService);
  forgetLoadedTournaments();
}, 60_000);

afterAll(async () => {
  await deleteTestUsers(app, userIds);
  await app.close();
});

describe("public data kept in memory until the tournament changes (Phase 12)", () => {
  it("shares one copy, refreshes on any audited change, and after a minute regardless", async () => {
    const now = Date.now();
    const [a, b] = await Promise.all([
      loadPublicTournament(prisma, tournamentId, now),
      loadPublicTournament(prisma, tournamentId, now),
    ]);
    expect(a).not.toBeNull();
    expect(b).toBe(a);

    // A change made outside the app writes no audit entry: kept for up to a minute.
    const name = a?.name ?? "";
    await prisma.tournament.update({ where: { id: tournamentId }, data: { name: `${name} X` } });
    expect(await loadPublicTournament(prisma, tournamentId, now + 30_000)).toBe(a);
    const later = await loadPublicTournament(prisma, tournamentId, now + 61_000);
    expect(later?.name).toBe(`${name} X`);

    // Any change through the app is audited, so the next load sees it at once.
    await agent
      .post(`/api/tournaments/${tournamentId}/notices`)
      .set(SAME_ORIGIN)
      .send({ text: "Gates open at 8." })
      .expect(201);
    const fresh = await loadPublicTournament(prisma, tournamentId, now + 62_000);
    expect(fresh).not.toBe(later);
    expect(fresh?.notices.map((n) => n.text)).toEqual(["Gates open at 8."]);
  });

  it("does not keep a tournament that does not exist", async () => {
    const missing = "01900000-0000-7000-8000-000000000000";
    expect(await loadPublicTournament(prisma, missing)).toBeNull();
    expect(await loadPublicTournament(prisma, missing)).toBeNull();
  });
});
