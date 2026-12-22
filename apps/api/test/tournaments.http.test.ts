import type { NestExpressApplication } from "@nestjs/platform-express";
import {
  DEFAULT_SEEDING_MAP,
  DEFAULT_SCHEDULE_RULES,
  DEFAULT_SHOOT_OUT_RULES,
  DEFAULT_STANDINGS_RULES,
  TIEBREAKERS,
  computeStandings,
} from "@football/engine";
import {
  DEFAULT_FORFEIT_GOALS,
  TIEBREAKER_IDS,
  tournamentDetailSchema,
  tournamentSummarySchema,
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
let desk: Agent;
let ownerId: string;
const userIds: string[] = [];

beforeAll(async () => {
  app = await startApp();
  prisma = app.get(PrismaService);
  const [a, b, c] = await Promise.all([
    createTestUser(app),
    createTestUser(app),
    createTestUser(app, "DESK"),
  ]);
  userIds.push(a.id, b.id, c.id);
  ownerId = a.id;
  [owner, other, desk] = await Promise.all([
    signedInAgent(app, a.email),
    signedInAgent(app, b.email),
    signedInAgent(app, c.email),
  ]);
});

afterAll(async () => {
  await deleteTestUsers(app, userIds);
  await app.close();
});

/** The engine's standings defaults plus the forfeit score (decisions 0006 and 0007). */
const DEFAULT_RULES = {
  ...DEFAULT_STANDINGS_RULES,
  shootOuts: { enabled: false, ...DEFAULT_SHOOT_OUT_RULES },
  forfeitGoals: DEFAULT_FORFEIT_GOALS,
  schedule: DEFAULT_SCHEDULE_RULES,
  seeding: DEFAULT_SEEDING_MAP,
};

const ELITE_CUP = { name: "Elite Cup", startDate: "2027-01-16", endDate: "2027-01-17" };

async function createTournament(agent: Agent = owner, body: object = ELITE_CUP) {
  const res = await agent.post("/api/tournaments").set(SAME_ORIGIN).send(body).expect(201);
  return tournamentDetailSchema.parse(res.body);
}

describe("tournaments (B1)", () => {
  it("creates a tournament with the default time zone and audits it", async () => {
    const t = await createTournament();
    expect(t).toMatchObject({ ...ELITE_CUP, timeZone: "Pacific/Auckland", venues: [] });

    const entry = await prisma.auditEntry.findFirstOrThrow({ where: { entityId: t.id } });
    expect(entry).toMatchObject({
      actorUserId: ownerId,
      tournamentId: t.id,
      action: "tournament.create",
      after: { ...ELITE_CUP, id: t.id, timeZone: "Pacific/Auckland" },
    });
  });

  it("lists only the organiser's own tournaments", async () => {
    const mine = await createTournament(owner, { ...ELITE_CUP, name: "Mine" });
    const theirs = await createTournament(other, { ...ELITE_CUP, name: "Theirs" });
    const res = await owner.get("/api/tournaments").expect(200);
    const ids = tournamentSummarySchema
      .array()
      .parse(res.body)
      .map((t) => t.id);
    expect(ids).toContain(mine.id);
    expect(ids).not.toContain(theirs.id);
  });

  it("updates details and records before and after", async () => {
    const t = await createTournament();
    const res = await owner
      .put(`/api/tournaments/${t.id}`)
      .set(SAME_ORIGIN)
      .send({
        name: "Elite Cup 2027",
        startDate: "2027-01-15",
        endDate: "2027-01-17",
        timeZone: "Pacific/Chatham",
      })
      .expect(200);
    expect(res.body).toMatchObject({
      name: "Elite Cup 2027",
      startDate: "2027-01-15",
      timeZone: "Pacific/Chatham",
    });

    const entry = await prisma.auditEntry.findFirstOrThrow({
      where: { entityId: t.id, action: "tournament.update" },
    });
    expect(entry.before).toMatchObject({ name: "Elite Cup", startDate: "2027-01-16" });
    expect(entry.after).toMatchObject({ name: "Elite Cup 2027", startDate: "2027-01-15" });
  });

  it("rejects invalid details with 400 and the field at fault", async () => {
    const res = await owner
      .post("/api/tournaments")
      .set(SAME_ORIGIN)
      .send({ ...ELITE_CUP, endDate: "2027-01-10" })
      .expect(400);
    expect(res.body.issues).toEqual([
      { path: "endDate", message: "The end date cannot be before the start date." },
    ]);
  });

  it("does not let a desk volunteer create tournaments", async () => {
    await desk.post("/api/tournaments").set(SAME_ORIGIN).send(ELITE_CUP).expect(403);
  });
});

describe("venues and pitches (B1)", () => {
  it("adds venues and pitches in order, renames and deletes them, auditing each change", async () => {
    const t = await createTournament();
    const base = `/api/tournaments/${t.id}/venues`;

    let res = await owner
      .post(base)
      .set(SAME_ORIGIN)
      .send({ name: "Bill McKinlay Park", address: "Grey Lynn" })
      .expect(201);
    const venueId = tournamentDetailSchema.parse(res.body).venues[0]?.id;
    await owner.post(base).set(SAME_ORIGIN).send({ name: "Second Park" }).expect(201);

    await owner
      .post(`${base}/${venueId}/pitches`)
      .set(SAME_ORIGIN)
      .send({ name: "Pitch 1" })
      .expect(201);
    res = await owner
      .post(`${base}/${venueId}/pitches`)
      .set(SAME_ORIGIN)
      .send({ name: "Pitch 2" })
      .expect(201);
    let detail = tournamentDetailSchema.parse(res.body);
    expect(detail.venues.map((v) => v.name)).toEqual(["Bill McKinlay Park", "Second Park"]);
    expect(detail.venues[0]?.pitches.map((p) => p.name)).toEqual(["Pitch 1", "Pitch 2"]);
    expect(detail.venues[0]?.address).toBe("Grey Lynn");

    const pitchId = detail.venues[0]?.pitches[0]?.id;
    res = await owner
      .patch(`${base}/${venueId}/pitches/${pitchId}`)
      .set(SAME_ORIGIN)
      .send({ name: "Pitch 1A" })
      .expect(200);
    expect(tournamentDetailSchema.parse(res.body).venues[0]?.pitches[0]?.name).toBe("Pitch 1A");

    res = await owner
      .patch(`${base}/${venueId}`)
      .set(SAME_ORIGIN)
      .send({ name: "Bill McKinlay", address: "" })
      .expect(200);
    expect(tournamentDetailSchema.parse(res.body).venues[0]).toMatchObject({
      name: "Bill McKinlay",
      address: null,
    });

    res = await owner.delete(`${base}/${venueId}/pitches/${pitchId}`).set(SAME_ORIGIN).expect(200);
    expect(tournamentDetailSchema.parse(res.body).venues[0]?.pitches.map((p) => p.name)).toEqual([
      "Pitch 2",
    ]);

    res = await owner.delete(`${base}/${venueId}`).set(SAME_ORIGIN).expect(200);
    detail = tournamentDetailSchema.parse(res.body);
    expect(detail.venues.map((v) => v.name)).toEqual(["Second Park"]);

    const actions = await prisma.auditEntry.findMany({
      where: { tournamentId: t.id },
      orderBy: { seq: "asc" },
      select: { action: true },
    });
    expect(actions.map((a) => a.action)).toEqual([
      "tournament.create",
      "venue.create",
      "venue.create",
      "pitch.create",
      "pitch.create",
      "pitch.update",
      "venue.update",
      "pitch.delete",
      "venue.delete",
    ]);
  });

  it("refuses duplicate venue and pitch names with 409", async () => {
    const t = await createTournament();
    const base = `/api/tournaments/${t.id}/venues`;
    const res = await owner.post(base).set(SAME_ORIGIN).send({ name: "Park" }).expect(201);
    const venueId = tournamentDetailSchema.parse(res.body).venues[0]?.id;
    await owner.post(base).set(SAME_ORIGIN).send({ name: "Park" }).expect(409);
    await owner.post(`${base}/${venueId}/pitches`).set(SAME_ORIGIN).send({ name: "1" }).expect(201);
    const dup = await owner
      .post(`${base}/${venueId}/pitches`)
      .set(SAME_ORIGIN)
      .send({ name: "1" })
      .expect(409);
    expect(dup.body.message).toBe('A pitch named "1" already exists at this venue.');
  });
});

describe("standings rules (B3, H1; decision 0006)", () => {
  const PARTICIPATION = {
    points: { win: 3, draw: 2, loss: 1 },
    tiebreakers: ["goal-difference", "h2h-points", "wins"],
    reapplyHeadToHead: false,
    shootOuts: { enabled: true, win: 2, loss: 1, winnerGoal: false },
    forfeitGoals: 2,
    schedule: { matchMinutes: 25, minRestMinutes: 15 },
    seeding: {
      cup: [
        ["A1", "D2"],
        ["B1", "C2"],
        ["C1", "B2"],
        ["D1", "A2"],
      ],
      plate: DEFAULT_SEEDING_MAP.plate,
    },
  };

  it("start with the engine's documented defaults", async () => {
    const t = await createTournament();
    expect(t.rules).toEqual(DEFAULT_RULES);
    // The shared schema and the engine name the same tiebreakers.
    expect([...TIEBREAKER_IDS]).toEqual([...TIEBREAKERS]);
  });

  it("can be changed, are returned as the engine takes them, and are audited", async () => {
    const t = await createTournament();
    const res = await owner
      .put(`/api/tournaments/${t.id}/rules`)
      .set(SAME_ORIGIN)
      .send(PARTICIPATION)
      .expect(200);
    const rules = tournamentDetailSchema.parse(res.body).rules;
    expect(rules).toEqual(PARTICIPATION);
    expect(() => computeStandings({ teamIds: ["x", "y"], fixtures: [], rules })).not.toThrow();

    const entry = await prisma.auditEntry.findFirstOrThrow({
      where: { tournamentId: t.id, action: "tournament.rules" },
    });
    expect(entry.before).toEqual(DEFAULT_RULES);
    expect(entry.after).toEqual(PARTICIPATION);
  });

  it("refuse impossible settings with 400 and the field at fault", async () => {
    const t = await createTournament();
    const put = (body: object) =>
      owner.put(`/api/tournaments/${t.id}/rules`).set(SAME_ORIGIN).send(body).expect(400);
    let res = await put({ ...PARTICIPATION, points: { win: 1, draw: 1, loss: 0 } });
    expect(res.body.issues).toEqual([
      { path: "points.win", message: "A win must be worth more than a draw." },
    ]);
    res = await put({ ...PARTICIPATION, shootOuts: { ...PARTICIPATION.shootOuts, win: 1 } });
    expect(res.body.issues).toEqual([
      {
        path: "shootOuts.win",
        message: "A shoot-out win must be worth more than a shoot-out loss.",
      },
    ]);
    res = await put({ ...PARTICIPATION, tiebreakers: ["wins", "wins"] });
    expect(res.body.issues).toEqual([
      { path: "tiebreakers", message: "Each tiebreaker can be used once." },
    ]);
    res = await put({ ...PARTICIPATION, tiebreakers: [] });
    expect(res.body.issues).toEqual([
      { path: "tiebreakers", message: "Choose at least one tiebreaker." },
    ]);
    await put({ ...PARTICIPATION, tiebreakers: ["coin-toss"] });
    // A seeding map must use each Cup or Plate position once (E5; decision 0008 §2).
    res = await put({
      ...PARTICIPATION,
      seeding: {
        ...PARTICIPATION.seeding,
        cup: [["A1", "A3"], ...PARTICIPATION.seeding.cup.slice(1)],
      },
    });
    expect(res.body.message).toBe(
      "The Cup takes A1, A2, B1, B2, C1, C2, D1, D2; A3 cannot be used in it.",
    );
    await put({ ...PARTICIPATION, points: { win: 11, draw: 1, loss: 0 } });

    const after = tournamentDetailSchema.parse(
      (await owner.get(`/api/tournaments/${t.id}`).expect(200)).body,
    );
    expect(after.rules).toEqual(DEFAULT_RULES);
  });

  it("are protected by database checks too", async () => {
    const t = await createTournament();
    await expect(
      prisma.tournament.update({ where: { id: t.id }, data: { pointsWin: 1, pointsDraw: 1 } }),
    ).rejects.toThrow(/tournaments_points_check/);
    await expect(
      prisma.tournament.update({ where: { id: t.id }, data: { tiebreakers: ["coin-toss"] } }),
    ).rejects.toThrow(/tournaments_tiebreakers_check/);
  });
});

describe("organisers cannot see each other's tournaments (A3)", () => {
  it("returns 404, never 403, for every route on another organiser's tournament", async () => {
    const t = await createTournament(owner);
    let res = await owner
      .post(`/api/tournaments/${t.id}/venues`)
      .set(SAME_ORIGIN)
      .send({ name: "Park" })
      .expect(201);
    const venueId = tournamentDetailSchema.parse(res.body).venues[0]?.id;
    res = await owner
      .post(`/api/tournaments/${t.id}/venues/${venueId}/pitches`)
      .set(SAME_ORIGIN)
      .send({ name: "1" })
      .expect(201);
    const pitchId = tournamentDetailSchema.parse(res.body).venues[0]?.pitches[0]?.id;

    const base = `/api/tournaments/${t.id}`;
    for (const agent of [other, desk]) {
      await agent.get(base).expect(404);
      await agent.put(base).set(SAME_ORIGIN).send(ELITE_CUP).expect(404);
      await agent.put(`${base}/rules`).set(SAME_ORIGIN).send(DEFAULT_RULES).expect(404);
      await agent.post(`${base}/venues`).set(SAME_ORIGIN).send({ name: "Mine now" }).expect(404);
      await agent
        .patch(`${base}/venues/${venueId}`)
        .set(SAME_ORIGIN)
        .send({ name: "x" })
        .expect(404);
      await agent.delete(`${base}/venues/${venueId}`).set(SAME_ORIGIN).expect(404);
      await agent
        .post(`${base}/venues/${venueId}/pitches`)
        .set(SAME_ORIGIN)
        .send({ name: "2" })
        .expect(404);
      await agent
        .patch(`${base}/venues/${venueId}/pitches/${pitchId}`)
        .set(SAME_ORIGIN)
        .send({ name: "x" })
        .expect(404);
      await agent
        .delete(`${base}/venues/${venueId}/pitches/${pitchId}`)
        .set(SAME_ORIGIN)
        .expect(404);
    }

    // Nothing changed.
    res = await owner.get(base).expect(200);
    expect(tournamentDetailSchema.parse(res.body).venues).toEqual([
      { id: venueId, name: "Park", address: null, pitches: [{ id: pitchId, name: "1" }] },
    ]);
  });

  it("cannot reach a venue of one tournament through another tournament's URL", async () => {
    const mine = await createTournament(other);
    const theirs = await createTournament(owner);
    const res = await owner
      .post(`/api/tournaments/${theirs.id}/venues`)
      .set(SAME_ORIGIN)
      .send({ name: "Park" })
      .expect(201);
    const venueId = tournamentDetailSchema.parse(res.body).venues[0]?.id;
    await other
      .patch(`/api/tournaments/${mine.id}/venues/${venueId}`)
      .set(SAME_ORIGIN)
      .send({ name: "x" })
      .expect(404);
    await other
      .post(`/api/tournaments/${mine.id}/venues/${venueId}/pitches`)
      .set(SAME_ORIGIN)
      .send({ name: "x" })
      .expect(404);
  });

  it("treats a malformed id as not found", async () => {
    await owner.get("/api/tournaments/not-a-uuid").expect(404);
    await owner.get("/api/tournaments/00000000-0000-7000-8000-000000000000").expect(404);
  });
});
