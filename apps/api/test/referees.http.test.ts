import type { NestExpressApplication } from "@nestjs/platform-express";
import {
  ageGroupChangeResultSchema,
  ageGroupDetailSchema,
  lockPreviewSchema,
  matchSheetListSchema,
  myMatchListSchema,
  refereeAccountResultSchema,
  refereeBoardSchema,
  scheduleViewSchema,
  tournamentDetailSchema,
  type RefereeBoard,
} from "@football/schemas";
import { randomUUID } from "node:crypto";
import request from "supertest";
import type { Agent } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaService } from "../src/database/prisma.service.js";
import { SAME_ORIGIN, createTestUser, deleteTestUsers, signedInAgent } from "./support/app.js";
import { startSeeded } from "./support/seeded.js";

// Referees and their appointments (R1 to R3; decision 0018 §6).

let app: NestExpressApplication;
let organiser: Agent;
let tournamentId: string;
let day: string;
let poolA: [string, string]; // the two Pool A round 1 matches
let poolB: string;
let ageGroupUrl: (name: string) => string;
const userIds: string[] = [];
const refereeEmails: string[] = [];

const base = () => `/api/tournaments/${tournamentId}`;
const newEmail = () => {
  const email = `referee-${randomUUID()}@example.test`;
  refereeEmails.push(email);
  return email;
};
const board = async (): Promise<RefereeBoard> =>
  refereeBoardSchema.parse((await organiser.get(`${base()}/referees`).expect(200)).body);

async function addReferee(name = "Rae Referee", email = newEmail()) {
  const res = await organiser
    .post(`${base()}/referees`)
    .set(SAME_ORIGIN)
    .send({ name, email })
    .expect(201);
  const result = refereeAccountResultSchema.parse(res.body);
  const id = result.board.referees.find((r) => r.email === email)!.id;
  return { email, id, ...result };
}

async function signInWith(email: string, password: string) {
  const agent = request.agent(app.getHttpServer());
  await agent.post("/api/auth/sign-in").set(SAME_ORIGIN).send({ email, password }).expect(200);
  return agent;
}

const appoint = (fixtureId: string, refereeId: string | null) =>
  organiser.put(`${base()}/fixtures/${fixtureId}/referee`).set(SAME_ORIGIN).send({ refereeId });

beforeAll(async () => {
  const seeded = await startSeeded();
  app = seeded.app;
  organiser = seeded.agent;
  tournamentId = seeded.tournament.id;
  day = seeded.tournament.startDate;
  ageGroupUrl = seeded.ageGroupUrl;
  userIds.push(seeded.userId);
  await organiser
    .post(`${seeded.ageGroupUrl("U10")}/draw/lock`)
    .set(SAME_ORIGIN)
    .expect(200);
  const withVenue = tournamentDetailSchema.parse(
    (
      await organiser
        .post(`${base()}/venues`)
        .set(SAME_ORIGIN)
        .send({ name: "Ref Park" })
        .expect(201)
    ).body,
  );
  const venueId = withVenue.venues.find((v) => v.name === "Ref Park")!.id;
  for (const name of ["Pitch 1", "Pitch 2"]) {
    await organiser
      .post(`${base()}/venues/${venueId}/pitches`)
      .set(SAME_ORIGIN)
      .send({ name })
      .expect(201);
  }
  const view = scheduleViewSchema.parse(
    (await organiser.get(`${base()}/schedule`).expect(200)).body,
  );
  const pitches = view.pitches.filter((p) => p.venueName === "Ref Park").map((p) => p.id);
  const roundOne = view.fixtures.filter((f) => f.label === "Pool A, round 1").map((f) => f.id);
  poolA = [roundOne[0]!, roundOne[1]!];
  poolB = view.fixtures.find((f) => f.label === "Pool B, round 1")!.id;
  // Both Pool A matches at 09:00 on two pitches; Pool B at 10:00.
  for (const [fixtureId, pitchId, time] of [
    [poolA[0], pitches[0], "09:00"],
    [poolA[1], pitches[1], "09:00"],
    [poolB, pitches[0], "10:00"],
  ] as const) {
    await organiser
      .put(`${base()}/fixtures/${fixtureId}/placement`)
      .set(SAME_ORIGIN)
      .send({ placement: { pitchId, date: day, time } })
      .expect(200);
  }
}, 60_000);

afterAll(async () => {
  const prisma = app.get(PrismaService);
  const referees = await prisma.user.findMany({
    where: { email: { in: refereeEmails } },
    select: { id: true },
  });
  await deleteTestUsers(app, [...userIds, ...referees.map((r) => r.id)]);
  await app.close();
});

describe("referees (R1 to R3)", () => {
  it("are added with a one-time password and see only the matches they are appointed to", async () => {
    const rae = await addReferee();
    expect(rae.password).toMatch(/^[a-z2-9]{5}(-[a-z2-9]{5}){3}$/);
    expect(rae.board.referees).toEqual([
      expect.objectContaining({ name: "Rae Referee", appointments: 0, canResetPassword: true }),
    ]);
    // Placed matches come first, in kick-off order.
    expect(rae.board.matches.slice(0, 3).map((m) => m.placement?.time)).toEqual([
      "09:00",
      "09:00",
      "10:00",
    ]);

    const appointed = refereeBoardSchema.parse((await appoint(poolB, rae.id).expect(200)).body);
    expect(appointed.matches.find((m) => m.fixtureId === poolB)?.refereeId).toBe(rae.id);
    expect(appointed.warnings).toEqual([]);

    const referee = await signInWith(rae.email, rae.password!);
    expect((await referee.get("/api/auth/me").expect(200)).body.role).toBe("REFEREE");
    const mine = myMatchListSchema.parse((await referee.get("/api/my/matches").expect(200)).body);
    expect(mine).toEqual([
      expect.objectContaining({
        fixtureId: poolB,
        label: "Pool B, round 1",
        ageGroupName: "U10",
        tournament: expect.objectContaining({ id: tournamentId }),
        placement: expect.objectContaining({
          time: "10:00",
          pitchName: "Pitch 1",
          venueName: "Ref Park",
        }),
        status: "awaiting",
      }),
    ]);
    expect(mine[0]?.home.name).not.toBe("");

    // Nothing else: no tournament, no desk, no referee board, no appointing.
    await referee.get(base()).expect(404);
    await referee.get(`${base()}/desk`).expect(404);
    await referee.get(`${base()}/referees`).expect(404);
    await referee
      .put(`${base()}/fixtures/${poolB}/referee`)
      .set(SAME_ORIGIN)
      .send({ refereeId: rae.id })
      .expect(404);
    expect((await referee.get("/api/tournaments").expect(200)).body).toEqual([]);
  });

  it("warn when a referee's matches overlap, without blocking", async () => {
    const sam = await addReferee("Sam Whistle");
    await appoint(poolA[0], sam.id).expect(200);
    const res = refereeBoardSchema.parse((await appoint(poolA[1], sam.id).expect(200)).body);
    expect(res.warnings).toEqual([
      {
        refereeId: sam.id,
        fixtureIds: [poolA[0], poolA[1]],
        message:
          "Sam Whistle is appointed to U10 Pool A, round 1 at 09:00 and U10 Pool A, round 1 at 09:00, which overlap.",
      },
    ]);
    expect(res.referees.find((r) => r.id === sam.id)?.appointments).toBe(2);

    // Clearing one appointment clears the warning; it is audited with before and after.
    const cleared = refereeBoardSchema.parse((await appoint(poolA[1], null).expect(200)).body);
    expect(cleared.warnings).toEqual([]);
    const audit = await app.get(PrismaService).auditEntry.findMany({
      where: { tournamentId, action: "referee.appoint", entityId: poolA[1] },
      orderBy: { seq: "asc" },
    });
    expect(audit.map((a) => [a.before, a.after])).toEqual([
      [
        { refereeId: null, label: "Pool A, round 1" },
        { refereeId: sam.id, label: "Pool A, round 1" },
      ],
      [
        { refereeId: sam.id, label: "Pool A, round 1" },
        { refereeId: null, label: "Pool A, round 1" },
      ],
    ]);
  });

  it("lose their appointments when removed from the tournament", async () => {
    const lee = await addReferee("Lee Line");
    await appoint(poolA[1], lee.id).expect(200);
    const referee = await signInWith(lee.email, lee.password!);
    expect((await referee.get("/api/my/matches").expect(200)).body).toHaveLength(1);

    const after = refereeBoardSchema.parse(
      (await organiser.delete(`${base()}/referees/${lee.id}`).set(SAME_ORIGIN).expect(200)).body,
    );
    expect(after.referees.find((r) => r.id === lee.id)).toBeUndefined();
    expect(after.matches.find((m) => m.fixtureId === poolA[1])?.refereeId).toBeNull();
    expect((await referee.get("/api/my/matches").expect(200)).body).toEqual([]);
    const entry = await app.get(PrismaService).auditEntry.findFirst({
      where: { tournamentId, action: "referee.revoke", entityId: lee.id },
    });
    expect(entry?.before).toEqual({ appointments: [poolA[1]] });
  });

  it("can only be appointed once added, and only to this tournament's matches", async () => {
    const stranger = await createTestUser(app, "REFEREE");
    userIds.push(stranger.id);
    await appoint(poolB, stranger.id).expect(404);
    await appoint(randomUUID(), null).expect(404);

    const desk = await createTestUser(app, "DESK");
    userIds.push(desk.id);
    const res = await organiser
      .post(`${base()}/referees`)
      .set(SAME_ORIGIN)
      .send({ name: "Desk", email: desk.email })
      .expect(409);
    expect(res.body.message).toContain("already a desk account");
  });

  it("are out of reach of other organisers, who cannot reset their password", async () => {
    const shared = await addReferee("Shared Ref");
    const other = await createTestUser(app);
    userIds.push(other.id);
    const otherAgent = await signedInAgent(app, other.email);
    await otherAgent.get(`${base()}/referees`).expect(404);
    const t = await otherAgent
      .post("/api/tournaments")
      .set(SAME_ORIGIN)
      .send({ name: "Other Cup", startDate: "2027-02-01", endDate: "2027-02-02" })
      .expect(201);
    await otherAgent
      .post(`/api/tournaments/${t.body.id}/referees`)
      .set(SAME_ORIGIN)
      .send({ name: "Shared Ref", email: shared.email })
      .expect(201);

    expect((await board()).referees.find((r) => r.id === shared.id)?.canResetPassword).toBe(false);
    await organiser.post(`${base()}/referees/${shared.id}/password`).set(SAME_ORIGIN).expect(409);

    // A referee only this organiser uses can be given a new password.
    const own = await addReferee("Own Ref");
    const reset = await organiser
      .post(`${base()}/referees/${own.id}/password`)
      .set(SAME_ORIGIN)
      .expect(200);
    await signInWith(own.email, reset.body.password as string);
  });

  it("keep matches that come back the same through a swap, an unlock and a relock", async () => {
    const u11 = ageGroupUrl("U11");
    const post = (path: string, body?: object) =>
      organiser.post(`${u11}${path}`).set(SAME_ORIGIN).send(body);
    await post("/draw/lock").expect(200);
    const detail = ageGroupDetailSchema.parse((await organiser.get(u11).expect(200)).body);
    const pool = (name: string) => detail.pools.find((p) => p.name === name)!.id;
    const inPool = (name: string) => detail.teams.filter((t) => t.poolId === pool(name));
    const [x] = inPool("A");
    const [y] = inPool("B");
    const matches = (await board()).matches.filter((m) => m.ageGroupName === "U11");
    const plays = (m: (typeof matches)[number], name: string) =>
      m.home.name === name || m.away.name === name;
    const poolA = matches.filter((m) => m.label.startsWith("Pool A,"));
    const withX = poolA.find((m) => plays(m, x!.name))!;
    const withoutX = poolA.find((m) => !plays(m, x!.name))!;
    const poolC = matches.find((m) => m.label.startsWith("Pool C,"))!;
    const ref = await addReferee("Kept Referee");
    for (const m of [withX, withoutX, poolC]) await appoint(m.fixtureId, ref.id).expect(200);

    const preview = await post("/draw/swap-preview", { teamAId: x!.id, teamBId: y!.id }).expect(
      200,
    );
    expect(preview.body.warnings).toContain("1 match loses its referee because its teams change.");
    const swapped = ageGroupChangeResultSchema.parse(
      (await post("/draw/swap", { teamAId: x!.id, teamBId: y!.id }).expect(200)).body,
    );
    expect(swapped.warnings).toContainEqual({
      code: "referee-appointment-dropped",
      message: `Kept Referee is no longer the referee for ${withX.label}: its teams changed.`,
    });
    const pairing = (m: (typeof matches)[number]) => `${m.label}|${m.home.name}|${m.away.name}`;
    const appointed = async () =>
      (await board()).matches
        .filter((m) => m.ageGroupName === "U11" && m.refereeId === ref.id)
        .map(pairing)
        .sort();
    expect(await appointed()).toEqual([pairing(withoutX), pairing(poolC)].sort());

    await post("/draw/unlock").expect(200);
    const prisma = app.get(PrismaService);
    const unlock = await prisma.auditEntry.findFirst({
      where: { tournamentId, action: "draw.unlock" },
      orderBy: { seq: "desc" },
    });
    expect(unlock?.after).toMatchObject({ refereeAppointmentsHeld: 2 });
    const lockPreview = lockPreviewSchema.parse(
      (await organiser.get(`${u11}/draw/lock-preview`).expect(200)).body,
    );
    expect(lockPreview.warnings).toContain(
      "2 referee appointments were kept from before the unlock. Matches with the same teams get their referee back; the others lose it.",
    );
    const relocked = ageGroupChangeResultSchema.parse((await post("/draw/lock").expect(200)).body);
    expect(relocked.warnings.filter((w) => w.code === "referee-appointment-dropped")).toEqual([]);
    expect(await appointed()).toEqual([pairing(withoutX), pairing(poolC)].sort());
    expect(await prisma.heldRefereeAppointment.count({ where: { tournamentId } })).toBe(0);
  });

  it("print match sheets (R4) with both squads, for the organiser and for the referee", async () => {
    const sid = await addReferee("Sheet Referee");
    await appoint(poolB, sid.id).expect(200);
    const match = (await board()).matches.find((m) => m.fixtureId === poolB)!;
    await organiser
      .post(`/api/teams/${match.home.id}/players`)
      .set(SAME_ORIGIN)
      .send({ fullName: "Sheet Player", birthDate: "2016-05-05", shirtNumber: 9 })
      .expect(201);

    const sheets = async (agent: Agent, url: string) =>
      matchSheetListSchema.parse((await agent.get(url).expect(200)).body);
    const mine = await sheets(organiser, `${base()}/match-sheets?refereeId=${sid.id}`);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({
      fixtureId: poolB,
      refereeName: "Sheet Referee",
      knockout: false,
      placement: expect.objectContaining({ time: "10:00" }),
      home: { id: match.home.id, squad: [{ shirtNumber: 9, fullName: "Sheet Player" }] },
      away: { squad: [] },
    });
    // Only public squad fields: no birth dates.
    expect(JSON.stringify(mine)).not.toContain("2016-05-05");

    const u10Id = ageGroupUrl("U10").split("/").pop()!;
    const u10 = await sheets(organiser, `${base()}/match-sheets?ageGroupId=${u10Id}`);
    expect(u10.length).toBeGreaterThan(1);
    expect(u10.every((sheet) => sheet.ageGroupName === "U10")).toBe(true);
    expect(u10.some((sheet) => sheet.knockout)).toBe(true);
    await organiser.get(`${base()}/match-sheets?refereeId=nope`).expect(400);

    const referee = await signInWith(sid.email, sid.password!);
    expect(await sheets(referee, "/api/my/match-sheets")).toEqual(mine);
    await referee.get(`${base()}/match-sheets`).expect(404);
  });
});
