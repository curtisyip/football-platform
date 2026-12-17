import type { NestExpressApplication } from "@nestjs/platform-express";
import {
  ageGroupChangeResultSchema,
  ageGroupDetailSchema,
  clubListSchema,
  tournamentDetailSchema,
} from "@football/schemas";
import type { Agent } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PERSONAL_FIELDS_CHANGED } from "../src/audit/audit.service.js";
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

/** A new tournament with one age group; returns the teams URL and ids. */
async function newAgeGroup(agent: Agent = owner, ageGroup: object = { name: "U10" }) {
  let res = await agent
    .post("/api/tournaments")
    .set(SAME_ORIGIN)
    .send({ name: "Elite Cup", startDate: "2027-01-16", endDate: "2027-01-17" })
    .expect(201);
  const tournamentId = tournamentDetailSchema.parse(res.body).id;
  res = await agent
    .post(`/api/tournaments/${tournamentId}/age-groups`)
    .set(SAME_ORIGIN)
    .send(ageGroup)
    .expect(201);
  const ageGroupId = tournamentDetailSchema.parse(res.body).ageGroups[0]?.id ?? "";
  const base = `/api/tournaments/${tournamentId}/age-groups/${ageGroupId}`;
  return { tournamentId, ageGroupId, base, teams: `${base}/teams` };
}

async function addTeam(url: string, body: object, agent: Agent = owner) {
  const res = await agent.post(url).set(SAME_ORIGIN).send(body).expect(201);
  return ageGroupChangeResultSchema.parse(res.body);
}

describe("teams (C2, C3, C5)", () => {
  it("adds a team, creating its club, and audits both without the contact's details", async () => {
    const { tournamentId, teams } = await newAgeGroup();
    const result = await addTeam(teams, {
      name: "Eastern Suburbs U10",
      clubName: "Eastern Suburbs AFC",
      seed: 1,
      contactName: "Alex Coach",
      contactEmail: "Alex@Example.NZ",
      contactPhone: "021 555 0100",
    });
    expect(result.warnings).toEqual([]);
    expect(result.ageGroup.teams).toEqual([
      {
        id: expect.any(String),
        name: "Eastern Suburbs U10",
        club: { id: expect.any(String), name: "Eastern Suburbs AFC" },
        status: "CONFIRMED",
        seed: 1,
        contactName: "Alex Coach",
        contactEmail: "alex@example.nz",
        contactPhone: "021 555 0100",
        poolId: null,
        position: null,
      },
    ]);

    const entries = await prisma.auditEntry.findMany({
      where: { tournamentId },
      orderBy: { seq: "asc" },
    });
    expect(entries.map((e) => e.action)).toEqual([
      "tournament.create",
      "age-group.create",
      "club.create",
      "team.create",
    ]);
    const teamEntry = entries[3];
    expect(teamEntry?.after).toMatchObject({
      name: "Eastern Suburbs U10",
      clubName: "Eastern Suburbs AFC",
      seed: 1,
      [PERSONAL_FIELDS_CHANGED]: ["contactName", "contactEmail", "contactPhone"],
    });
    expect(JSON.stringify(entries.map((e) => [e.action, e.before, e.after]))).not.toMatch(
      /Alex|example\.nz|0100/,
    );
  });

  it("reuses a club when the name matches ignoring case and spacing", async () => {
    const { teams } = await newAgeGroup();
    await addTeam(teams, { name: "Bay Olympic Blue", clubName: "Bay Olympic" });
    const result = await addTeam(teams, {
      name: "Bay Olympic White",
      clubName: "  bay   OLYMPIC ",
    });
    const [a, b] = result.ageGroup.teams;
    expect(a?.club).toEqual(b?.club);
    expect(a?.club.name).toBe("Bay Olympic");
  });

  it("warns about a new club that looks like an existing one, but still saves (rule 6)", async () => {
    const { teams } = await newAgeGroup();
    await addTeam(teams, { name: "Ponsonby 1", clubName: "Ponsonby AFC" });
    const result = await addTeam(teams, { name: "Ponsonby 2", clubName: "Ponsonby F.C." });
    expect(result.warnings).toEqual([
      {
        code: "similar-club",
        message:
          'New club "Ponsonby F.C." looks like existing club "Ponsonby AFC". If they are the same club, edit the team to use "Ponsonby AFC".',
      },
    ]);
    expect(result.ageGroup.teams.map((t) => t.club.name).sort()).toEqual([
      "Ponsonby AFC",
      "Ponsonby F.C.",
    ]);
  });

  it("warns about a seed another team already has", async () => {
    const { teams } = await newAgeGroup();
    await addTeam(teams, { name: "A", clubName: "Club A", seed: 2 });
    const result = await addTeam(teams, { name: "B", clubName: "Club B", seed: 2 });
    expect(result.warnings).toEqual([
      { code: "duplicate-seed", message: "Seed 2 is also given to A." },
    ]);
  });

  it("edits a team, moving it to another club, with before and after audited", async () => {
    const { teams } = await newAgeGroup();
    const added = await addTeam(teams, {
      name: "Glenfield",
      clubName: "Glenfield Rovers",
      contactName: "Sam",
    });
    const teamId = added.ageGroup.teams[0]?.id ?? "";
    const res = await owner
      .patch(`${teams}/${teamId}`)
      .set(SAME_ORIGIN)
      .send({
        name: "Glenfield Rovers U10",
        clubName: "Glenfield Rovers FC",
        contactName: "Jo",
        seed: "4",
      })
      .expect(200);
    const result = ageGroupChangeResultSchema.parse(res.body);
    expect(result.ageGroup.teams[0]).toMatchObject({
      name: "Glenfield Rovers U10",
      club: { name: "Glenfield Rovers FC" },
      seed: 4,
      contactName: "Jo",
    });
    expect(result.warnings.map((w) => w.code)).toEqual(["similar-club"]);

    const entry = await prisma.auditEntry.findFirstOrThrow({
      where: { entityId: teamId, action: "team.update" },
    });
    expect(entry.before).toMatchObject({
      name: "Glenfield",
      clubName: "Glenfield Rovers",
      seed: null,
    });
    expect(entry.after).toMatchObject({
      name: "Glenfield Rovers U10",
      clubName: "Glenfield Rovers FC",
      seed: 4,
      [PERSONAL_FIELDS_CHANGED]: ["contactName"],
    });
  });

  it("refuses a duplicate team name in the same age group", async () => {
    const { teams } = await newAgeGroup();
    await addTeam(teams, { name: "Onehunga", clubName: "Onehunga Sports" });
    const res = await owner
      .post(teams)
      .set(SAME_ORIGIN)
      .send({ name: "Onehunga", clubName: "Other" })
      .expect(409);
    expect(res.body.message).toBe('A team named "Onehunga" is already in this age group.');
  });

  it("refuses a team beyond the cap, counting only confirmed teams", async () => {
    const { teams } = await newAgeGroup(owner, { name: "U9", teamCap: 2 });
    await addTeam(teams, { name: "One", clubName: "Club One" });
    const two = await addTeam(teams, { name: "Two", clubName: "Club Two" });
    const res = await owner
      .post(teams)
      .set(SAME_ORIGIN)
      .send({ name: "Three", clubName: "Club Three" })
      .expect(409);
    expect(res.body.message).toBe("U9 is full (2 of 2 teams).");

    const twoId = two.ageGroup.teams.find((t) => t.name === "Two")?.id;
    await owner.post(`${teams}/${twoId}/withdraw`).set(SAME_ORIGIN).expect(200);
    await addTeam(teams, { name: "Three", clubName: "Club Three" });
    await owner.post(`${teams}/${twoId}/reinstate`).set(SAME_ORIGIN).expect(409);
  });

  it("withdraws a team, taking it out of its pool, and reinstates it", async () => {
    const { ageGroupId, teams } = await newAgeGroup();
    const added = await addTeam(teams, { name: "Fencibles", clubName: "Fencibles United" });
    const teamId = added.ageGroup.teams[0]?.id ?? "";
    const poolId = added.ageGroup.pools[0]?.id ?? "";
    await prisma.poolPlacement.create({
      data: { teamEntryId: teamId, ageGroupId, poolId, position: 1 },
    });

    let res = await owner.post(`${teams}/${teamId}/withdraw`).set(SAME_ORIGIN).expect(200);
    let team = ageGroupChangeResultSchema.parse(res.body).ageGroup.teams[0];
    expect(team).toMatchObject({ status: "WITHDRAWN", poolId: null, position: null });
    const withdrawal = await prisma.auditEntry.findFirstOrThrow({
      where: { entityId: teamId, action: "team.withdraw" },
    });
    expect(withdrawal.before).toEqual({ status: "CONFIRMED", poolId, position: 1 });

    await owner.post(`${teams}/${teamId}/withdraw`).set(SAME_ORIGIN).expect(409);
    res = await owner.post(`${teams}/${teamId}/reinstate`).set(SAME_ORIGIN).expect(200);
    team = ageGroupChangeResultSchema.parse(res.body).ageGroup.teams[0];
    expect(team).toMatchObject({ status: "CONFIRMED", poolId: null });
  });

  it("returns the age group with its pools and teams", async () => {
    const { base, teams } = await newAgeGroup();
    await addTeam(teams, { name: "Zeta", clubName: "Club Z" });
    await addTeam(teams, { name: "Alpha", clubName: "Club A" });
    const res = await owner.get(base).expect(200);
    const detail = ageGroupDetailSchema.parse(res.body);
    expect(detail.tournament.name).toBe("Elite Cup");
    expect(detail.pools.map((p) => p.name)).toEqual(["A", "B", "C", "D"]);
    expect(detail.teams.map((t) => t.name)).toEqual(["Alpha", "Zeta"]);
  });
});

describe("clubs belong to one organiser (decision 0004 §6, A3)", () => {
  it("are shared, not duplicated, when two teams name a new club at the same moment", async () => {
    const [a, b] = await Promise.all([newAgeGroup(), newAgeGroup()]);
    const clubName = `Race FC ${Date.now()}`;
    const [ra, rb] = await Promise.all([
      addTeam(a.teams, { name: "Race U10", clubName }),
      addTeam(b.teams, { name: "Race U10", clubName }),
    ]);
    const clubA = ra.ageGroup.teams[0]?.club.id;
    expect(clubA).toBeDefined();
    expect(rb.ageGroup.teams[0]?.club.id).toBe(clubA);
    expect(
      await prisma.auditEntry.count({ where: { action: "club.create", entityId: clubA ?? "" } }),
    ).toBe(1);
  });

  it("lists only the organiser's own clubs, and never reuses another organiser's club", async () => {
    const mine = await newAgeGroup(owner);
    const theirs = await newAgeGroup(other);
    await addTeam(mine.teams, { name: "Mine", clubName: "Shared Name FC" });
    const result = await addTeam(
      theirs.teams,
      { name: "Theirs", clubName: "Shared Name FC" },
      other,
    );
    expect(result.warnings).toEqual([]);

    const myClubs = clubListSchema.parse((await owner.get("/api/clubs").expect(200)).body);
    const theirClubs = clubListSchema.parse((await other.get("/api/clubs").expect(200)).body);
    const myClub = myClubs.find((c) => c.name === "Shared Name FC");
    const theirClub = theirClubs.find((c) => c.name === "Shared Name FC");
    expect(myClub?.teamCount).toBe(1);
    expect(myClub?.id).not.toBe(theirClub?.id);
    expect(myClubs.map((c) => c.id)).not.toContain(theirClub?.id);
  });

  it("returns 404 to another organiser on every team route", async () => {
    const { base, teams } = await newAgeGroup(owner);
    const added = await addTeam(teams, { name: "Mine", clubName: "My Club" });
    const teamId = added.ageGroup.teams[0]?.id;
    await other.get(base).expect(404);
    await other.post(teams).set(SAME_ORIGIN).send({ name: "x", clubName: "y" }).expect(404);
    await other
      .patch(`${teams}/${teamId}`)
      .set(SAME_ORIGIN)
      .send({ name: "x", clubName: "y" })
      .expect(404);
    await other.post(`${teams}/${teamId}/withdraw`).set(SAME_ORIGIN).expect(404);
    await other.post(`${teams}/${teamId}/reinstate`).set(SAME_ORIGIN).expect(404);
  });

  it("cannot reach a team through a different age group's URL", async () => {
    const first = await newAgeGroup(owner);
    const second = await newAgeGroup(owner);
    const added = await addTeam(first.teams, { name: "Mine", clubName: "My Club" });
    const teamId = added.ageGroup.teams[0]?.id;
    await owner
      .patch(`${second.teams}/${teamId}`)
      .set(SAME_ORIGIN)
      .send({ name: "x", clubName: "y" })
      .expect(404);
  });
});
