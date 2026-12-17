import type { NestExpressApplication } from "@nestjs/platform-express";
import {
  ageGroupChangeResultSchema,
  ageGroupDetailSchema,
  lockPreviewSchema,
  swapPreviewSchema,
  tournamentDetailSchema,
  type AgeGroupDetail,
} from "@football/schemas";
import type { Agent } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaService } from "../src/database/prisma.service.js";
import { SAME_ORIGIN, createTestUser, deleteTestUsers, signedInAgent } from "./support/app.js";
import { startSeeded } from "./support/seeded.js";

let app: NestExpressApplication;
let agent: Agent;
let prisma: PrismaService;
let url: (ageGroup: string) => string;
let tournamentId: string;
const userIds: string[] = [];

beforeAll(async () => {
  const seeded = await startSeeded();
  app = seeded.app;
  agent = seeded.agent;
  url = seeded.ageGroupUrl;
  tournamentId = seeded.tournament.id;
  userIds.push(seeded.userId);
  prisma = app.get(PrismaService);
}, 60_000);

afterAll(async () => {
  await deleteTestUsers(app, userIds);
  await app.close();
});

const detail = async (ageGroup: string): Promise<AgeGroupDetail> =>
  ageGroupDetailSchema.parse((await agent.get(url(ageGroup)).expect(200)).body);
const post = (path: string, body: object = {}) => agent.post(path).set(SAME_ORIGIN).send(body);
const team = (d: AgeGroupDetail, name: string) => {
  const t = d.teams.find((x) => x.name === name);
  if (!t) throw new Error(`No team ${name}`);
  return t;
};
const poolName = (d: AgeGroupDetail, poolId: string | null) =>
  d.pools.find((p) => p.id === poolId)?.name;

describe("lock preview (D4)", () => {
  it("explains why an unplaced draw cannot be locked", async () => {
    const preview = lockPreviewSchema.parse(
      (await agent.get(`${url("U12")}/draw/lock-preview`).expect(200)).body,
    );
    expect(preview).toEqual({
      ready: false,
      problems: [
        "Pool A has 0 of 4 teams.",
        "Pool B has 0 of 4 teams.",
        "Pool C has 0 of 4 teams.",
        "Pool D has 0 of 4 teams.",
        "16 confirmed teams are not in a pool.",
      ],
      warnings: [],
      fixtures: [],
    });
    const res = await post(`${url("U12")}/draw/lock`).expect(409);
    expect(res.body.message).toMatch(/^The draw cannot be locked yet\. Pool A has 0 of 4 teams\./);
  });

  it("shows the 24 pool and 24 bracket fixtures and same-club warnings for a full draw, changing nothing", async () => {
    const preview = lockPreviewSchema.parse(
      (await agent.get(`${url("U10")}/draw/lock-preview`).expect(200)).body,
    );
    expect(preview.ready).toBe(true);
    expect(preview.fixtures).toHaveLength(48);
    expect(preview.fixtures[0]).toEqual({
      label: "Pool A, round 1",
      home: "Harbourside U10",
      away: "Harbourside White U10",
    });
    // Bracket fixtures follow, sides in words (E2; decision 0008 §1, §2).
    expect(preview.fixtures[24]).toEqual({
      label: "Cup QF1",
      home: "1st in Pool A",
      away: "2nd in Pool B",
    });
    expect(preview.fixtures.at(-1)).toEqual({
      label: "Plate 7th place",
      home: "Loser Plate 5th–8th semi 1",
      away: "Loser Plate 5th–8th semi 2",
    });
    expect(preview.warnings).toContain(
      "Pool A has 2 Harbourside AFC teams: Harbourside U10, Harbourside White U10.",
    );
    expect((await detail("U10")).fixtures).toEqual([]);
  });
});

describe("locking the draw (D4, D5, E1)", () => {
  it("creates 6 fixtures per pool, 24 in all, and logs the lock", async () => {
    const res = await post(`${url("U9")}/draw/lock`).expect(200);
    const result = ageGroupChangeResultSchema.parse(res.body);
    const d = result.ageGroup;
    expect(d.drawLockedAt).not.toBeNull();
    expect(d.fixtures).toHaveLength(24);
    expect(d.fixtures.map((f) => f.sequence)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
    for (const pool of d.pools) {
      const poolFixtures = d.fixtures.filter((f) => f.poolId === pool.id);
      expect(poolFixtures).toHaveLength(6);
      // Every team in the pool plays the other three exactly once.
      const teams = d.teams.filter((t) => t.poolId === pool.id).map((t) => t.id);
      for (const id of teams) {
        const opponents = poolFixtures
          .filter((f) => f.home.id === id || f.away.id === id)
          .map((f) => (f.home.id === id ? f.away.id : f.home.id));
        expect(opponents.sort()).toEqual(teams.filter((t) => t !== id).sort());
      }
    }
    expect(result.warnings.map((w) => w.code)).toContain("same-club-in-pool");

    const entry = await prisma.auditEntry.findFirstOrThrow({
      where: { tournamentId, action: "draw.lock" },
    });
    expect(entry.after).toMatchObject({ locked: true, fixtures: 48 });
    // The Cup and Plate are created with the pool fixtures (E2), numbered after them.
    const bracket = await prisma.fixture.findMany({
      where: { ageGroupId: d.id, stage: { not: "POOL" } },
      orderBy: { sequence: "asc" },
    });
    expect(bracket).toHaveLength(24);
    expect(bracket[0]).toMatchObject({
      sequence: 25,
      stage: "CUP",
      code: "CUP-QF1",
      homeSource: "A1",
      awaySource: "B2",
      homeTeamId: null,
    });

    const t = tournamentDetailSchema.parse(
      (await agent.get(`/api/tournaments/${tournamentId}`).expect(200)).body,
    );
    expect(t.ageGroups.find((a) => a.name === "U9")?.drawLocked).toBe(true);
  });

  it("refuses to lock twice, to place teams freely, or to add teams once locked", async () => {
    await post(`${url("U9")}/draw/lock`).expect(409);
    const d = await detail("U9");
    const someone = d.teams[0];
    const placed = await agent
      .put(`${url("U9")}/teams/${someone?.id}/placement`)
      .set(SAME_ORIGIN)
      .send({ poolId: null })
      .expect(409);
    expect(placed.body.message).toBe(
      "The U9 draw is locked. Swap two teams between pools instead.",
    );
    const added = await post(`${url("U9")}/teams`, {
      name: "Late Entry",
      clubName: "Late FC",
    }).expect(409);
    expect(added.body.message).toBe("The U9 draw is locked, so teams cannot be added.");
  });
});

describe("swapping teams after lock (D4)", () => {
  it("previews the fixtures that change, without changing anything", async () => {
    const d = await detail("U9");
    const a = team(d, "Kauri Park U9"); // Pool B
    const b = team(d, "Riverside Rovers U9"); // Pool D
    const res = await post(`${url("U9")}/draw/swap-preview`, {
      teamAId: a.id,
      teamBId: b.id,
    }).expect(200);
    const preview = swapPreviewSchema.parse(res.body);
    expect(preview.summary).toBe(
      "Kauri Park U9 moves from Pool B to Pool D, and Riverside Rovers U9 from Pool D to Pool B.",
    );
    expect(preview.removed).toHaveLength(6);
    expect(preview.added).toHaveLength(6);
    expect(
      preview.removed.every((f) => [f.home, f.away].some((n) => n === a.name || n === b.name)),
    ).toBe(true);
    expect(preview).toMatchObject({ scheduledAffected: 0, resultsAffected: 0 });
    expect((await detail("U9")).fixtures.map((f) => f.id)).toEqual(d.fixtures.map((f) => f.id));
  });

  it("swaps pools and positions, regenerating only the two pools' fixtures", async () => {
    const before = await detail("U9");
    const a = team(before, "Kauri Park U9");
    const b = team(before, "Riverside Rovers U9");
    const res = await post(`${url("U9")}/draw/swap`, { teamAId: a.id, teamBId: b.id }).expect(200);
    const after = ageGroupChangeResultSchema.parse(res.body).ageGroup;

    expect([poolName(after, team(after, a.name).poolId), team(after, a.name).position]).toEqual([
      poolName(before, b.poolId),
      b.position,
    ]);
    expect([poolName(after, team(after, b.name).poolId), team(after, b.name).position]).toEqual([
      poolName(before, a.poolId),
      a.position,
    ]);

    expect(after.fixtures).toHaveLength(24);
    expect(after.fixtures.map((f) => f.sequence)).toEqual(
      Array.from({ length: 24 }, (_, i) => i + 1),
    );
    const untouched = (d: AgeGroupDetail) =>
      d.fixtures.filter((f) => !["B", "D"].includes(poolName(d, f.poolId) ?? "")).map((f) => f.id);
    expect(untouched(after)).toEqual(untouched(before));
    const inB = after.fixtures.filter((f) => poolName(after, f.poolId) === "B");
    expect(inB.filter((f) => f.home.id === b.id || f.away.id === b.id)).toHaveLength(3);
    expect(inB.some((f) => f.home.id === a.id || f.away.id === a.id)).toBe(false);

    const entry = await prisma.auditEntry.findFirstOrThrow({
      where: { tournamentId, action: "draw.swap" },
    });
    expect(entry.after).toMatchObject({ fixturesRemoved: 6, fixturesAdded: 6 });
  });

  it("refuses two teams from the same pool", async () => {
    const d = await detail("U9");
    const poolA = d.teams.filter((t) => poolName(d, t.poolId) === "A");
    const res = await post(`${url("U9")}/draw/swap`, {
      teamAId: poolA[0]?.id,
      teamBId: poolA[1]?.id,
    }).expect(409);
    expect(res.body.message).toMatch(/already in the same pool/);
  });
});

describe("withdrawal after lock (decision 0005 §5)", () => {
  it("keeps the team in its pool with its fixtures, flagged", async () => {
    const d = await detail("U9");
    const leaving = team(d, "Northcote City U9");
    const res = await post(`${url("U9")}/teams/${leaving.id}/withdraw`).expect(200);
    const result = ageGroupChangeResultSchema.parse(res.body);
    const after = team(result.ageGroup, leaving.name);
    expect(after).toMatchObject({
      status: "WITHDRAWN",
      poolId: leaving.poolId,
      position: leaving.position,
    });
    const flagged = result.ageGroup.fixtures.filter((f) => f.flags.includes("withdrawn-team"));
    expect(flagged).toHaveLength(3);
    expect(flagged.every((f) => f.home.id === leaving.id || f.away.id === leaving.id)).toBe(true);
    expect(result.warnings).toEqual([
      {
        code: "withdrawn-after-lock",
        message:
          "Northcote City U9 keeps its 3 fixtures, flagged, because the draw is locked. Decide what happens to them.",
      },
    ]);
  });
});

describe("reinstating after lock", () => {
  it("brings back a team that kept its place, clearing the flags", async () => {
    const d = await detail("U9");
    const leaving = team(d, "Northcote City U9");
    await post(`${url("U9")}/teams/${leaving.id}/reinstate`).expect(200);
    const back = await detail("U9");
    expect(team(back, leaving.name)).toMatchObject({ status: "CONFIRMED", poolId: leaving.poolId });
    expect(back.fixtures.some((f) => f.flags.length > 0)).toBe(false);
    await post(`${url("U9")}/teams/${leaving.id}/withdraw`).expect(200);
  });
});

describe("unlocking (decision 0005 §4)", () => {
  it("deletes the fixtures, frees withdrawn teams' places and logs it", async () => {
    const res = await post(`${url("U9")}/draw/unlock`).expect(200);
    const d = ageGroupChangeResultSchema.parse(res.body).ageGroup;
    expect(d.drawLockedAt).toBeNull();
    expect(d.fixtures).toEqual([]);
    expect(team(d, "Northcote City U9")).toMatchObject({ status: "WITHDRAWN", poolId: null });
    const entry = await prisma.auditEntry.findFirstOrThrow({
      where: { tournamentId, action: "draw.unlock" },
    });
    expect(entry.before).toEqual({ locked: true, fixtures: 48 });
    expect(entry.after).toEqual({ locked: false, fixtures: 0, withdrawnTeamsRemovedFromPools: 1 });
    await post(`${url("U9")}/draw/unlock`).expect(409);
  });
});

describe("fixture counts across the seed (Phase 2 done-when)", () => {
  it("gives 48 fixtures (24 pool, 24 bracket) to each of U10 and U11 when locked", async () => {
    for (const ageGroup of ["U10", "U11"]) {
      await post(`${url(ageGroup)}/draw/lock`).expect(200);
      const count = await prisma.fixture.count({
        where: { ageGroup: { tournamentId, name: ageGroup } },
      });
      expect(count).toBe(48);
    }
  });
});

describe("other organisers (A3)", () => {
  it("get 404 from every draw route", async () => {
    const stranger = await createTestUser(app);
    userIds.push(stranger.id);
    const other = await signedInAgent(app, stranger.email);
    const d = await detail("U10");
    const body = { teamAId: d.teams[0]?.id, teamBId: d.teams[1]?.id };
    await other.get(`${url("U10")}/draw/lock-preview`).expect(404);
    for (const path of ["lock", "unlock", "swap-preview", "swap"]) {
      await other
        .post(`${url("U10")}/draw/${path}`)
        .set(SAME_ORIGIN)
        .send(body)
        .expect(404);
    }
  });
});
