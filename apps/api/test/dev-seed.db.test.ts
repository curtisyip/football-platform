import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import {
  ageGroupChangeResultSchema,
  ageGroupDetailSchema,
  ageGroupStandingsSchema,
  tournamentDetailSchema,
} from "@football/schemas";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/configure-app.js";
import { PrismaService } from "../src/database/prisma.service.js";
import { DevSeedModule } from "../src/dev-seed/dev-seed.module.js";
import { DevSeedService, type SeedSummary } from "../src/dev-seed/dev-seed.service.js";
import { SAME_ORIGIN, deleteTestUsers } from "./support/app.js";

// Needs the local database (docker compose up -d) or DATABASE_URL in CI.

let app: NestExpressApplication;
let summary: SeedSummary;
let userId: string;
const email = `seed-${randomUUID()}@example.test`;
const password = "a long enough seed test password";

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule, DevSeedModule],
  }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app);
  await app.init();
  summary = await app.get(DevSeedService).run({ email, password });
  userId = (await app.get(PrismaService).user.findUniqueOrThrow({ where: { email } })).id;
}, 60_000);

afterAll(async () => {
  await deleteTestUsers(app, [userId]);
  await app.close();
});

describe("dev seed (C6)", () => {
  it("creates the organiser and one tournament of 4 age groups with 16 teams each", async () => {
    expect(summary.createdOrganiser).toBe(true);
    const agent = request.agent(app.getHttpServer());
    await agent.post("/api/auth/sign-in").set(SAME_ORIGIN).send({ email, password }).expect(200);
    const res = await agent.get(`/api/tournaments/${summary.tournamentId}`).expect(200);
    const t = tournamentDetailSchema.parse(res.body);
    expect(t.ageGroups.map((a) => [a.name, a.teamCount])).toEqual([
      ["U9", 16],
      ["U10", 16],
      ["U11", 16],
      ["U12", 16],
    ]);
    expect(t.venues.map((v) => v.pitches.length)).toEqual([6, 2]);
  });

  it("includes the messy rows: similar clubs, a missing seed, same-club teams in one pool", async () => {
    expect(summary.warnings).toEqual(
      expect.arrayContaining([
        'Club "Eastern Suburb AFC" looks like "Eastern Suburbs AFC".',
        'Club "Te Atatu United" looks like "Te Atatū United".',
        "U10: Pool A has 2 Harbourside AFC teams: Harbourside U10, Harbourside White U10.",
      ]),
    );
    const prisma = app.get(PrismaService);
    // "  bayview   OLYMPIC " reused the existing club instead of creating a second one.
    expect(
      await prisma.club.count({ where: { organiserId: userId, nameKey: "bayview olympic" } }),
    ).toBe(1);
    expect(
      await prisma.teamEntry.count({
        where: { ageGroup: { tournamentId: summary.tournamentId }, seed: null },
      }),
    ).toBe(4);
  });

  it("places three age groups in pools and leaves the last for manual placement", async () => {
    const prisma = app.get(PrismaService);
    const counts = await prisma.ageGroup.findMany({
      where: { tournamentId: summary.tournamentId },
      orderBy: { sortOrder: "asc" },
      select: {
        name: true,
        _count: { select: { pools: true } },
        pools: { select: { _count: { select: { placements: true } } } },
      },
    });
    expect(counts.map((a) => [a.name, a.pools.map((p) => p._count.placements)])).toEqual([
      ["U9", [4, 4, 4, 4]],
      ["U10", [4, 4, 4, 4]],
      ["U11", [4, 4, 4, 4]],
      ["U12", [0, 0, 0, 0]],
    ]);
  });

  it("audits every row as the seed script", async () => {
    const prisma = app.get(PrismaService);
    const actors = await prisma.auditEntry.groupBy({
      by: ["actorLabel", "actorUserId"],
      where: { tournamentId: summary.tournamentId },
      _count: true,
    });
    expect(actors).toEqual([
      { actorLabel: "seed script", actorUserId: null, _count: expect.any(Number) },
    ]);
    expect(actors[0]?._count).toBeGreaterThan(64 + 48);
  });

  it("can be edited in the app: move a team and withdraw another (Phase 1 done-when)", async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post("/api/auth/sign-in").set(SAME_ORIGIN).send({ email, password }).expect(200);
    const t = tournamentDetailSchema.parse(
      (await agent.get(`/api/tournaments/${summary.tournamentId}`)).body,
    );
    const u12 = t.ageGroups.find((a) => a.name === "U12");
    const base = `/api/tournaments/${t.id}/age-groups/${u12?.id}`;
    const detail = ageGroupDetailSchema.parse((await agent.get(base).expect(200)).body);
    const [first, second] = detail.teams;

    let res = await agent
      .put(`${base}/teams/${first?.id}/placement`)
      .set(SAME_ORIGIN)
      .send({ poolId: detail.pools[0]?.id })
      .expect(200);
    expect(
      ageGroupChangeResultSchema.parse(res.body).ageGroup.teams.find((x) => x.id === first?.id)
        ?.position,
    ).toBe(1);

    res = await agent.post(`${base}/teams/${second?.id}/withdraw`).set(SAME_ORIGIN).expect(200);
    expect(
      ageGroupChangeResultSchema.parse(res.body).ageGroup.teams.find((x) => x.id === second?.id)
        ?.status,
    ).toBe("WITHDRAWN");
  });

  it("does not lock draws unless asked", () => {
    expect(summary.fixtures).toBe(0);
  });

  it("locks U9 and U10 when asked, with 24 pool and 24 bracket fixtures each (D4, E1, E2)", async () => {
    const locked = await app.get(DevSeedService).run({ email, password, lockDraws: true });
    expect(locked.fixtures).toBe(96);
    const prisma = app.get(PrismaService);
    const ageGroups = await prisma.ageGroup.findMany({
      where: { tournamentId: locked.tournamentId },
      select: { name: true, drawLockedAt: true, _count: { select: { fixtures: true } } },
      orderBy: { sortOrder: "asc" },
    });
    expect(ageGroups.map((a) => [a.name, a.drawLockedAt !== null, a._count.fixtures])).toEqual([
      ["U9", true, 48],
      ["U10", true, 48],
      ["U11", false, 0],
      ["U12", false, 0],
    ]);
    expect(
      await prisma.auditEntry.count({
        where: {
          tournamentId: locked.tournamentId,
          action: "draw.lock",
          actorLabel: "seed script",
        },
      }),
    ).toBe(2);

    // Results (G3): all 24 in U9, U10's first two rounds (16); desk access for the dev desk.
    expect(locked.results).toBe(40);
    expect(
      await prisma.result.count({
        where: { fixture: { ageGroup: { tournamentId: locked.tournamentId } } },
      }),
    ).toBe(40);
    const desk = await prisma.deskAccess.findMany({
      where: { tournamentId: locked.tournamentId },
      include: { user: true },
    });
    expect(desk.map((d) => [d.user.email, d.user.role])).toEqual([["desk@example.test", "DESK"]]);
    // The dev team manager looks after the first U9 team's invented squad (decision 0018).
    const managed = await prisma.teamManager.findMany({
      where: { teamEntry: { ageGroup: { tournamentId: locked.tournamentId } } },
      include: { user: true, teamEntry: { include: { _count: { select: { players: true } } } } },
    });
    expect(managed.map((m) => [m.user.email, m.user.role, m.teamEntry._count.players])).toEqual([
      ["manager@example.test", "TEAM_MANAGER", 3],
    ]);
    const appointed = await prisma.refereeAppointment.findMany({
      where: { tournamentId: locked.tournamentId },
      include: { access: { include: { user: true } } },
    });
    expect(appointed.map((a) => a.access.user.email)).toEqual([
      "referee@example.test",
      "referee@example.test",
      "referee@example.test",
    ]);

    // U9 Pool D is all draws: complete, with a four-way tie for the organiser (H2).
    const agent = request.agent(app.getHttpServer());
    await agent.post("/api/auth/sign-in").set(SAME_ORIGIN).send({ email, password }).expect(200);
    const u9 = await prisma.ageGroup.findFirstOrThrow({
      where: { tournamentId: locked.tournamentId, name: "U9" },
    });
    const res = await agent
      .get(`/api/tournaments/${locked.tournamentId}/age-groups/${u9.id}/standings`)
      .expect(200);
    const poolD = ageGroupStandingsSchema.parse(res.body).pools.find((p) => p.poolName === "D");
    expect(poolD?.complete).toBe(true);
    expect(poolD?.unresolvedTies.map((t) => t.length)).toEqual([4]);
  });
});
