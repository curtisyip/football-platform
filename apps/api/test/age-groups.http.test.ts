import type { NestExpressApplication } from "@nestjs/platform-express";
import { FORMATS } from "@football/engine";
import { ageGroupFormatSchema, tournamentDetailSchema } from "@football/schemas";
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
let ownerId: string;
const userIds: string[] = [];

beforeAll(async () => {
  app = await startApp();
  prisma = app.get(PrismaService);
  const [a, b] = await Promise.all([createTestUser(app), createTestUser(app)]);
  userIds.push(a.id, b.id);
  ownerId = a.id;
  [owner, other] = await Promise.all([signedInAgent(app, a.email), signedInAgent(app, b.email)]);
});

afterAll(async () => {
  await deleteTestUsers(app, userIds);
  await app.close();
});

async function newTournament() {
  const res = await owner
    .post("/api/tournaments")
    .set(SAME_ORIGIN)
    .send({ name: "Elite Cup", startDate: "2027-01-16", endDate: "2027-01-17" })
    .expect(201);
  return tournamentDetailSchema.parse(res.body).id;
}

async function addAgeGroup(tournamentId: string, body: object = { name: "U10" }) {
  const res = await owner
    .post(`/api/tournaments/${tournamentId}/age-groups`)
    .set(SAME_ORIGIN)
    .send(body)
    .expect(201);
  return tournamentDetailSchema.parse(res.body);
}

/** Adds confirmed teams straight into the database (team entry arrives in the next step). */
async function insertTeams(ageGroupId: string, count: number) {
  const club = await prisma.club.create({
    data: { organiserId: ownerId, name: `Club ${ageGroupId}`, nameKey: `club ${ageGroupId}` },
  });
  await prisma.teamEntry.createMany({
    data: Array.from({ length: count }, (_, i) => ({
      ageGroupId,
      clubId: club.id,
      name: `Team ${i + 1}`,
    })),
  });
}

describe("age group formats", () => {
  it("has an engine definition for every format the API accepts", () => {
    for (const id of ageGroupFormatSchema.options) expect(FORMATS[id]).toBeDefined();
  });
});

describe("age groups (B2, B4)", () => {
  it("creates an age group with the defaults and Pools A to D, and audits it", async () => {
    const tournamentId = await newTournament();
    const detail = await addAgeGroup(tournamentId);
    expect(detail.ageGroups).toEqual([
      {
        id: expect.any(String),
        name: "U10",
        teamCap: 16,
        format: "POOLS_4X4_CUP8_PLATE8",
        standingsPublic: true,
        bornOnOrAfter: null,
        teamCount: 0,
        drawLocked: false,
        pools: ["A", "B", "C", "D"].map((name) => ({ id: expect.any(String), name })),
      },
    ]);
    const entry = await prisma.auditEntry.findFirstOrThrow({
      where: { tournamentId, action: "age-group.create" },
    });
    expect(entry.after).toEqual({
      name: "U10",
      teamCap: 16,
      format: "POOLS_4X4_CUP8_PLATE8",
      standingsPublic: true,
      bornOnOrAfter: null,
      pools: ["A", "B", "C", "D"],
    });
  });

  it("keeps age groups in the order they were added", async () => {
    const tournamentId = await newTournament();
    for (const name of ["U9", "U10", "U11", "U12"]) await addAgeGroup(tournamentId, { name });
    const res = await owner.get(`/api/tournaments/${tournamentId}`).expect(200);
    expect(tournamentDetailSchema.parse(res.body).ageGroups.map((a) => a.name)).toEqual([
      "U9",
      "U10",
      "U11",
      "U12",
    ]);
  });

  it("edits the name, cap and standings visibility, recording before and after", async () => {
    const tournamentId = await newTournament();
    const ageGroupId = (await addAgeGroup(tournamentId)).ageGroups[0]?.id;
    const res = await owner
      .patch(`/api/tournaments/${tournamentId}/age-groups/${ageGroupId}`)
      .set(SAME_ORIGIN)
      .send({ name: "U10 Boys", teamCap: 12, standingsPublic: false })
      .expect(200);
    expect(tournamentDetailSchema.parse(res.body).ageGroups[0]).toMatchObject({
      name: "U10 Boys",
      teamCap: 12,
      standingsPublic: false,
    });
    const entry = await prisma.auditEntry.findFirstOrThrow({
      where: { entityId: ageGroupId ?? "", action: "age-group.update" },
    });
    expect(entry.before).toMatchObject({ name: "U10", standingsPublic: true });
    expect(entry.after).toMatchObject({ name: "U10 Boys", standingsPublic: false });
  });

  it("refuses a duplicate name with 409", async () => {
    const tournamentId = await newTournament();
    await addAgeGroup(tournamentId);
    const res = await owner
      .post(`/api/tournaments/${tournamentId}/age-groups`)
      .set(SAME_ORIGIN)
      .send({ name: "U10" })
      .expect(409);
    expect(res.body.message).toBe('An age group named "U10" already exists.');
  });

  it("counts confirmed teams and will not set the cap below them", async () => {
    const tournamentId = await newTournament();
    const ageGroupId = (await addAgeGroup(tournamentId)).ageGroups[0]?.id ?? "";
    await insertTeams(ageGroupId, 3);
    const res = await owner.get(`/api/tournaments/${tournamentId}`).expect(200);
    expect(tournamentDetailSchema.parse(res.body).ageGroups[0]?.teamCount).toBe(3);
    await owner
      .patch(`/api/tournaments/${tournamentId}/age-groups/${ageGroupId}`)
      .set(SAME_ORIGIN)
      .send({ name: "U10", teamCap: 2 })
      .expect(409);
  });

  it("deletes an empty age group with its pools, but not one with teams", async () => {
    const tournamentId = await newTournament();
    await addAgeGroup(tournamentId, { name: "Empty" });
    const detail = await addAgeGroup(tournamentId, { name: "Full" });
    const [empty, full] = detail.ageGroups;
    await insertTeams(full?.id ?? "", 1);

    await owner
      .delete(`/api/tournaments/${tournamentId}/age-groups/${full?.id}`)
      .set(SAME_ORIGIN)
      .expect(409);
    const res = await owner
      .delete(`/api/tournaments/${tournamentId}/age-groups/${empty?.id}`)
      .set(SAME_ORIGIN)
      .expect(200);
    expect(tournamentDetailSchema.parse(res.body).ageGroups.map((a) => a.name)).toEqual(["Full"]);
    expect(await prisma.pool.count({ where: { ageGroupId: empty?.id ?? "" } })).toBe(0);
  });

  it("returns 404 to another organiser on every age group route (A3)", async () => {
    const tournamentId = await newTournament();
    const ageGroupId = (await addAgeGroup(tournamentId)).ageGroups[0]?.id;
    const base = `/api/tournaments/${tournamentId}/age-groups`;
    await other.post(base).set(SAME_ORIGIN).send({ name: "U11" }).expect(404);
    await other.patch(`${base}/${ageGroupId}`).set(SAME_ORIGIN).send({ name: "x" }).expect(404);
    await other.delete(`${base}/${ageGroupId}`).set(SAME_ORIGIN).expect(404);

    // Another organiser's own tournament URL cannot reach this age group either.
    const res = await other
      .post("/api/tournaments")
      .set(SAME_ORIGIN)
      .send({ name: "Theirs", startDate: "2027-01-16", endDate: "2027-01-16" })
      .expect(201);
    const theirs = tournamentDetailSchema.parse(res.body).id;
    await other
      .patch(`/api/tournaments/${theirs}/age-groups/${ageGroupId}`)
      .set(SAME_ORIGIN)
      .send({ name: "x" })
      .expect(404);
  });
});
