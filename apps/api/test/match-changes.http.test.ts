import type { NestExpressApplication } from "@nestjs/platform-express";
import {
  noticeListSchema,
  placementResultSchema,
  scheduleViewSchema,
  tournamentDetailSchema,
  type ScheduleView,
} from "@football/schemas";
import { randomUUID } from "node:crypto";
import type { Agent } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaService } from "../src/database/prisma.service.js";
import { SAME_ORIGIN, deleteTestUsers } from "./support/app.js";
import { startSeeded } from "./support/seeded.js";

let app: NestExpressApplication;
let agent: Agent;
let prisma: PrismaService;
let tournamentId: string;
let u10Url: string;
let u10Id: string;
let pitch1: string;
let pitch2: string;
const userIds: string[] = [];

beforeAll(async () => {
  const seeded = await startSeeded();
  app = seeded.app;
  agent = seeded.agent;
  tournamentId = seeded.tournament.id;
  userIds.push(seeded.userId);
  prisma = app.get(PrismaService);
  u10Url = seeded.ageGroupUrl("U10");
  u10Id = u10Url.split("/").pop() ?? "";
  await agent.post(`${u10Url}/draw/lock`).set(SAME_ORIGIN).expect(200);
  const t = tournamentDetailSchema.parse(
    (
      await agent
        .post(`/api/tournaments/${tournamentId}/venues`)
        .set(SAME_ORIGIN)
        .send({ name: "Changes Park" })
        .expect(201)
    ).body,
  );
  const venueId = t.venues.find((v) => v.name === "Changes Park")?.id ?? "";
  for (const name of ["1", "2"]) {
    await agent
      .post(`/api/tournaments/${tournamentId}/venues/${venueId}/pitches`)
      .set(SAME_ORIGIN)
      .send({ name })
      .expect(201);
  }
  const view = await schedule();
  [pitch1, pitch2] = view.pitches
    .filter((p) => p.venueName === "Changes Park")
    .map((p) => p.id) as [string, string];
}, 60_000);

afterAll(async () => {
  await deleteTestUsers(app, userIds);
  await app.close();
});

const base = () => `/api/tournaments/${tournamentId}`;
async function schedule(): Promise<ScheduleView> {
  return scheduleViewSchema.parse((await agent.get(`${base()}/schedule`).expect(200)).body);
}
const fixture = (view: ScheduleView, label: string) => {
  const f = view.fixtures.find((x) => x.label === label);
  if (!f) throw new Error(`No fixture ${label}`);
  return f;
};
const place = (id: string, pitchId: string, time: string) =>
  agent
    .put(`${base()}/fixtures/${id}/placement`)
    .set(SAME_ORIGIN)
    .send({ placement: { pitchId, date: "2027-01-16", time } });
const act = (id: string, action: string) =>
  agent.post(`${base()}/fixtures/${id}/${action}`).set(SAME_ORIGIN).send({});
const parsed = (body: unknown) => placementResultSchema.parse(body);

describe("reschedules (I1, I4; decision 0015)", () => {
  it("records old and new time and pitch, and shows the old time struck through", async () => {
    const f = fixture(await schedule(), "Pool B, round 1");
    await place(f.id, pitch1, "09:00").expect(200);
    // The first placement is not a change.
    expect(
      parsed((await place(f.id, pitch1, "09:00").expect(200)).body).schedule.fixtures.find(
        (x) => x.id === f.id,
      )?.lastChange,
    ).toBeNull();
    const moved = parsed((await place(f.id, pitch2, "10:00").expect(200)).body);
    const after = moved.schedule.fixtures.find((x) => x.id === f.id);
    expect(after?.lastChange).toMatchObject({
      kind: "RESCHEDULE",
      before: { date: "2027-01-16", time: "09:00", pitchName: "1" },
      after: { date: "2027-01-16", time: "10:00", pitchName: "2" },
    });
    const page = await agent.get(`/t/${tournamentId}/team/${f.home.id}`).expect(200);
    expect(page.text).toContain("<s>Sat 16 Jan 09:00 · Pitch 1</s>");
    expect(page.text).toMatch(/Time changed \w{3} \d+ \w{3} \d\d:\d\d/);
  });
});

describe("postponed and cancelled matches (I1, I5; decision 0015)", () => {
  it("postpones a match off the schedule, and a new time brings it back as a reschedule", async () => {
    const f = fixture(await schedule(), "Pool B, round 1");
    const res = parsed((await act(f.id, "postpone").expect(200)).body);
    const postponed = res.schedule.fixtures.find((x) => x.id === f.id);
    expect(postponed).toMatchObject({ status: "postponed", placement: null });
    expect(postponed?.lastChange?.kind).toBe("POSTPONE");
    const team = await agent.get(`/t/${tournamentId}/team/${f.home.id}`).expect(200);
    expect(team.text).toContain("Postponed: new time to be confirmed");
    await act(f.id, "postpone").expect(409);

    const back = parsed((await place(f.id, pitch1, "15:00").expect(200)).body);
    const again = back.schedule.fixtures.find((x) => x.id === f.id);
    expect(again?.status).toBe("awaiting");
    expect(again?.lastChange).toMatchObject({
      kind: "RESCHEDULE",
      before: { time: "10:00", pitchName: "2" },
      after: { time: "15:00", pitchName: "1" },
    });
  });

  it("cancels a knockout, flags it until decided, and refuses to place it until reinstated", async () => {
    const view = await schedule();
    const qf = fixture(view, "Cup QF1");
    const before = view.ageGroups[0]?.unplaced ?? 0;
    const res = parsed((await act(qf.id, "cancel").expect(200)).body);
    const cancelled = res.schedule.fixtures.find((x) => x.id === qf.id);
    expect(cancelled?.status).toBe("cancelled");
    expect(cancelled?.flags).toContain("cancelled-unresolved");
    expect(res.schedule.ageGroups[0]?.unplaced).toBe(before - 1);
    const refused = await place(qf.id, pitch1, "16:00").expect(409);
    expect(refused.body.message).toBe("This match is cancelled. Reinstate it before placing it.");
    const audit = await prisma.auditEntry.findFirstOrThrow({
      where: { action: "fixture.cancel", entityId: qf.id },
    });
    expect(audit.after).toMatchObject({ state: "CANCELLED" });

    const reinstated = parsed((await act(qf.id, "reinstate").expect(200)).body);
    expect(reinstated.schedule.fixtures.find((x) => x.id === qf.id)?.status).toBe("awaiting");
    await act(qf.id, "reinstate").expect(409);
  });

  it("decides a cancelled pool match by a forfeit, and refuses to cancel one with a result", async () => {
    const f = fixture(await schedule(), "Pool C, round 1");
    await act(f.id, "cancel").expect(200);
    const forfeit = await agent
      .put(`${base()}/fixtures/${f.id}/result`)
      .set(SAME_ORIGIN)
      .send({
        saveKey: randomUUID(),
        expectedVersion: f.resultVersion,
        change: { kind: "forfeit", forfeitedBy: "HOME" },
      })
      .expect(200);
    expect(forfeit.body.fixture.status).toBe("not-played");
    const other = fixture(await schedule(), "Pool C, round 1");
    expect(other.status).toBe("not-played");
    const refused = await act(f.id, "postpone").expect(409);
    expect(refused.body.message).toMatch(/has a result\. Clear it at the desk before postponing/);
  });

  it("is for the organiser only, and refuses unknown actions", async () => {
    const f = fixture(await schedule(), "Pool D, round 1");
    await act(f.id, "abandon").expect(404);
    await agent
      .post(`${base()}/fixtures/${randomUUID()}/postpone`)
      .set(SAME_ORIGIN)
      .send({})
      .expect(404);
  });
});

describe("notices (I2, I3; decision 0015)", () => {
  it("publishes a notice with a change, on the match and its team's page", async () => {
    const f = fixture(await schedule(), "Pool D, round 1");
    await place(f.id, pitch1, "12:00").expect(200);
    const res = await agent
      .put(`${base()}/fixtures/${f.id}/placement`)
      .set(SAME_ORIGIN)
      .send({
        placement: { pitchId: pitch2, date: "2027-01-16", time: "12:30" },
        notice: "  Moved to pitch 2 after rain.  ",
      })
      .expect(200);
    const moved = parsed(res.body).schedule.fixtures.find((x) => x.id === f.id);
    expect(moved?.notices.map((n) => n.text)).toEqual(["Moved to pitch 2 after rain."]);
    const page = await agent.get(`/t/${tournamentId}/team/${f.home.id}`).expect(200);
    expect(page.text).toContain("Moved to pitch 2 after rain.");
    await act(f.id, "postpone").send({ notice: "Postponed: thunder." }).expect(200);
    const list = noticeListSchema.parse((await agent.get(`${base()}/notices`).expect(200)).body);
    expect(list.map((n) => n.text)).toEqual([
      "Postponed: thunder.",
      "Moved to pitch 2 after rain.",
    ]);
    expect(list[0]?.fixture?.label).toBe("U10 Pool D, round 1");
  });

  it("shows a tournament-wide notice on every public page until cleared", async () => {
    const created = await agent
      .post(`${base()}/notices`)
      .set(SAME_ORIGIN)
      .send({ text: "Pitch 2 is closed after rain." })
      .expect(201);
    const notice = noticeListSchema.parse(created.body)[0];
    expect(notice).toMatchObject({ fixture: null, cleared: false });
    for (const path of [`/t/${tournamentId}/fixtures`, `/t/${tournamentId}/a/${u10Id}`]) {
      expect((await agent.get(path).expect(200)).text).toContain("Pitch 2 is closed after rain.");
    }
    const home = await agent.get(`/t/${tournamentId}`).expect(200);
    expect(home.text).toContain('<section class="notices" aria-label="Notices">');

    await agent.post(`${base()}/notices/${notice?.id}/clear`).set(SAME_ORIGIN).send({}).expect(200);
    const after = await agent.get(`/t/${tournamentId}`).expect(200);
    expect(after.text).not.toContain("Pitch 2 is closed after rain.");
    const audit = await prisma.auditEntry.findFirstOrThrow({
      where: { action: "notice.clear", entityId: notice?.id ?? "" },
    });
    expect(audit.before).toMatchObject({ text: "Pitch 2 is closed after rain." });
  });

  it("refuses a blank notice and a match from elsewhere", async () => {
    await agent.post(`${base()}/notices`).set(SAME_ORIGIN).send({ text: "   " }).expect(400);
    await agent
      .post(`${base()}/notices`)
      .set(SAME_ORIGIN)
      .send({ text: "Hello", fixtureId: randomUUID() })
      .expect(400);
  });
});
