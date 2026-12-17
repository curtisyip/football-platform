import type { NestExpressApplication } from "@nestjs/platform-express";
import {
  ageGroupChangeResultSchema,
  tournamentDetailSchema,
  type AgeGroupDetail,
} from "@football/schemas";
import type { Agent } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaService } from "../src/database/prisma.service.js";
import {
  SAME_ORIGIN,
  createTestUser,
  deleteTestUsers,
  signedInAgent,
  startApp,
} from "./support/app.js";

let app: NestExpressApplication;
let prisma: PrismaService;
let owner: Agent;
let other: Agent;
const userIds: string[] = [];

beforeAll(async () => {
  app = await startApp();
  prisma = app.get(PrismaService);
  const [a, b] = await Promise.all([createTestUser(app), createTestUser(app)]);
  userIds.push(a.id, b.id);
  [owner, other] = await Promise.all([signedInAgent(app, a.email), signedInAgent(app, b.email)]);
});

afterAll(async () => {
  await deleteTestUsers(app, userIds);
  await app.close();
});

/** A U10 age group with the given teams ([name, club]); returns the teams URL and detail. */
async function setup(teams: [string, string][]) {
  let res = await owner
    .post("/api/tournaments")
    .set(SAME_ORIGIN)
    .send({ name: "Elite Cup", startDate: "2027-01-16", endDate: "2027-01-17" })
    .expect(201);
  const tournamentId = tournamentDetailSchema.parse(res.body).id;
  res = await owner
    .post(`/api/tournaments/${tournamentId}/age-groups`)
    .set(SAME_ORIGIN)
    .send({ name: "U10" })
    .expect(201);
  const ageGroupId = tournamentDetailSchema.parse(res.body).ageGroups[0]?.id ?? "";
  const url = `/api/tournaments/${tournamentId}/age-groups/${ageGroupId}/teams`;
  let detail: AgeGroupDetail | undefined;
  for (const [name, clubName] of teams) {
    res = await owner.post(url).set(SAME_ORIGIN).send({ name, clubName }).expect(201);
    detail = ageGroupChangeResultSchema.parse(res.body).ageGroup;
  }
  if (!detail) throw new Error("no teams");
  const teamId = (name: string) => detail.teams.find((t) => t.name === name)?.id ?? "";
  const poolId = (name: string) => detail.pools.find((p) => p.name === name)?.id ?? null;
  const place = async (team: string, pool: string | null, status = 200) => {
    const r = await owner
      .put(`${url}/${teamId(team)}/placement`)
      .set(SAME_ORIGIN)
      .send({ poolId: pool === null ? null : poolId(pool) })
      .expect(status);
    return status === 200 ? ageGroupChangeResultSchema.parse(r.body) : r.body;
  };
  return { tournamentId, url, teamId, poolId, place };
}

const poolOf = (result: { ageGroup: AgeGroupDetail }, team: string) => {
  const t = result.ageGroup.teams.find((x) => x.name === team);
  return [result.ageGroup.pools.find((p) => p.id === t?.poolId)?.name ?? null, t?.position ?? null];
};

describe("manual pool placement (D3, D6)", () => {
  it("places teams at the lowest free position, moves them and takes them out, auditing each", async () => {
    const s = await setup([
      ["Alpha", "Club A1"],
      ["Bravo", "Club B1"],
      ["Charlie", "Club C1"],
    ]);
    let r = await s.place("Alpha", "A");
    expect(poolOf(r, "Alpha")).toEqual(["A", 1]);
    r = await s.place("Bravo", "A");
    expect(poolOf(r, "Bravo")).toEqual(["A", 2]);

    r = await s.place("Alpha", "B");
    expect(poolOf(r, "Alpha")).toEqual(["B", 1]);
    r = await s.place("Charlie", "A");
    expect(poolOf(r, "Charlie")).toEqual(["A", 1]); // fills the gap Alpha left

    r = await s.place("Bravo", null);
    expect(poolOf(r, "Bravo")).toEqual([null, null]);

    const moves = await prisma.auditEntry.findMany({
      where: {
        tournamentId: s.tournamentId,
        action: "pool-placement.move",
        entityId: s.teamId("Alpha"),
      },
      orderBy: { seq: "asc" },
    });
    expect(moves.map((m) => [m.before, m.after])).toEqual([
      [
        { poolId: null, poolName: null, position: null },
        { poolId: s.poolId("A"), poolName: "A", position: 1 },
      ],
      [
        { poolId: s.poolId("A"), poolName: "A", position: 1 },
        { poolId: s.poolId("B"), poolName: "B", position: 1 },
      ],
    ]);
  });

  it("writes nothing when the team is already in that pool", async () => {
    const s = await setup([["Alpha", "Club A1"]]);
    await s.place("Alpha", "A");
    await s.place("Alpha", "A");
    expect(
      await prisma.auditEntry.count({
        where: { tournamentId: s.tournamentId, action: "pool-placement.move" },
      }),
    ).toBe(1);
  });

  it("refuses a fifth team in a pool of four", async () => {
    const teams: [string, string][] = ["One", "Two", "Three", "Four", "Five"].map((n) => [
      n,
      `Club ${n}`,
    ]);
    const s = await setup(teams);
    for (const [name] of teams.slice(0, 4)) await s.place(name, "C");
    const body = await s.place("Five", "C", 409);
    expect(body.message).toBe("Pool C is full. Move a team out of it first.");
  });

  it("warns, but still places, a second team from the same club in a pool (rule 6)", async () => {
    const s = await setup([
      ["Eastern Red", "Eastern Suburbs"],
      ["Eastern Blue", "eastern suburbs"],
      ["Other", "Other FC"],
    ]);
    let r = await s.place("Eastern Red", "D");
    expect(r.warnings).toEqual([]);
    r = await s.place("Eastern Blue", "D");
    expect(poolOf(r, "Eastern Blue")).toEqual(["D", 2]);
    expect(r.warnings).toEqual([
      {
        code: "same-club-in-pool",
        message: "Pool D has 2 Eastern Suburbs teams: Eastern Blue, Eastern Red.",
      },
    ]);
    // A move elsewhere does not repeat a warning about another pool.
    r = await s.place("Other", "A");
    expect(r.warnings).toEqual([]);
  });

  it("refuses to place a withdrawn team", async () => {
    const s = await setup([["Alpha", "Club A1"]]);
    await owner
      .post(`${s.url}/${s.teamId("Alpha")}/withdraw`)
      .set(SAME_ORIGIN)
      .expect(200);
    const body = await s.place("Alpha", "A", 409);
    expect(body.message).toBe("Alpha is withdrawn, so it cannot be placed in a pool.");
  });

  it("refuses a pool from another age group, and hides everything from other organisers (A3)", async () => {
    const s = await setup([["Alpha", "Club A1"]]);
    const t = await setup([["Zulu", "Club Z1"]]);
    await owner
      .put(`${s.url}/${s.teamId("Alpha")}/placement`)
      .set(SAME_ORIGIN)
      .send({ poolId: t.poolId("A") })
      .expect(404);
    await other
      .put(`${s.url}/${s.teamId("Alpha")}/placement`)
      .set(SAME_ORIGIN)
      .send({ poolId: s.poolId("A") })
      .expect(404);
  });
});
