import type { NestExpressApplication } from "@nestjs/platform-express";
import {
  deskViewSchema,
  placementResultSchema,
  scheduleViewSchema,
  tournamentDetailSchema,
  type ScheduleView,
} from "@football/schemas";
import type { Agent } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaService } from "../src/database/prisma.service.js";
import { SAME_ORIGIN, createTestUser, deleteTestUsers, signedInAgent } from "./support/app.js";
import { startSeeded } from "./support/seeded.js";

let app: NestExpressApplication;
let agent: Agent;
let prisma: PrismaService;
let tournamentId: string;
let venueId: string;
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
  await agent
    .post(`${seeded.ageGroupUrl("U10")}/draw/lock`)
    .set(SAME_ORIGIN)
    .expect(200);
  const withVenue = tournamentDetailSchema.parse(
    (
      await agent
        .post(`/api/tournaments/${tournamentId}/venues`)
        .set(SAME_ORIGIN)
        .send({ name: "Waitākere Park" })
        .expect(201)
    ).body,
  );
  venueId = withVenue.venues.find((v) => v.name === "Waitākere Park")?.id ?? "";
  for (const name of ["Pitch 1", "Pitch 2"]) {
    await agent
      .post(`/api/tournaments/${tournamentId}/venues/${venueId}/pitches`)
      .set(SAME_ORIGIN)
      .send({ name })
      .expect(201);
  }
  const view = await schedule();
  [pitch1, pitch2] = view.pitches
    .filter((p) => p.venueName === "Waitākere Park")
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
const place = (fixtureId: string, placement: object | null) =>
  agent.put(`${base()}/fixtures/${fixtureId}/placement`).set(SAME_ORIGIN).send({ placement });
const fixture = (view: ScheduleView, label: string) => {
  const f = view.fixtures.find((x) => x.label === label);
  if (!f) throw new Error(`No fixture ${label}`);
  return f;
};

describe("the schedule (F1, F4; decision 0014)", () => {
  it("lists pitches and the locked age groups' fixtures, all unplaced at first", async () => {
    const view = await schedule();
    expect(view.pitches.map((p) => `${p.venueName} ${p.name}`)).toEqual(
      expect.arrayContaining(["Waitākere Park Pitch 1", "Waitākere Park Pitch 2"]),
    );
    expect(view.ageGroups).toEqual([
      expect.objectContaining({ name: "U10", total: 48, unplaced: 48 }),
    ]);
    expect(view.tournament).toMatchObject({ matchMinutes: 30, minRestMinutes: 30 });
    expect(view.conflicts).toEqual([]);
    // A Cup quarter-final waits for the 12 matches of its two pools.
    expect(fixture(view, "Cup QF1").feederIds).toHaveLength(12);
  });

  it("places a match in local time, sets its match day, and shows it on the desk", async () => {
    const first = fixture(await schedule(), "Pool A, round 1");
    const res = placementResultSchema.parse(
      (await place(first.id, { pitchId: pitch1, date: "2027-01-16", time: "09:00" }).expect(200))
        .body,
    );
    expect(res.warnings).toEqual([]);
    const placed = res.schedule.fixtures.find((f) => f.id === first.id);
    expect(placed?.placement).toEqual({
      pitchId: pitch1,
      pitchName: "Pitch 1",
      venueName: "Waitākere Park",
      // January is daylight time in New Zealand: UTC+13.
      startsAt: "2027-01-15T20:00:00.000Z",
      date: "2027-01-16",
      time: "09:00",
    });
    expect(placed?.matchDay).toBe("2027-01-16");
    expect(res.schedule.ageGroups[0]?.unplaced).toBe(47);
    const desk = deskViewSchema.parse((await agent.get(`${base()}/desk`).expect(200)).body);
    expect(desk.fixtures.find((f) => f.id === first.id)?.placement?.time).toBe("09:00");
  });
});

describe("conflict warnings (F2, F3; decision 0014)", () => {
  it("warns, without blocking, when a team plays twice at once, and logs the override", async () => {
    const view = await schedule();
    const first = fixture(view, "Pool A, round 1");
    // Round 2 of Pool A has a team from round 1's first match.
    const clash = view.fixtures.find(
      (f) =>
        f.label === "Pool A, round 2" &&
        [f.home.id, f.away.id].some((id) => id === first.home.id || id === first.away.id),
    );
    if (!clash) throw new Error("no clash candidate");
    const res = placementResultSchema.parse(
      (await place(clash.id, { pitchId: pitch2, date: "2027-01-16", time: "09:10" }).expect(200))
        .body,
    );
    expect(res.warnings.map((w) => w.code)).toEqual(["team-clash"]);
    expect(res.warnings[0]?.message).toMatch(
      /play two matches at once: U10 Pool A, round 1 at Sat 16 Jan 09:00/,
    );
    const audit = await prisma.auditEntry.findFirstOrThrow({
      where: { action: "fixture.place", entityId: clash.id },
      orderBy: { seq: "desc" },
    });
    expect(audit.after).toMatchObject({
      placement: { pitch: "Pitch 2", date: "2027-01-16", time: "09:10" },
      warnings: [res.warnings[0]?.message],
    });
    // Moving it an hour later clears the warning.
    const moved = placementResultSchema.parse(
      (await place(clash.id, { pitchId: pitch2, date: "2027-01-16", time: "10:00" }).expect(200))
        .body,
    );
    expect(moved.warnings).toEqual([]);
  });

  it("warns when a pitch is double-booked and when the rest gap is short", async () => {
    const view = await schedule();
    const other = view.fixtures.find((f) => f.label === "Pool B, round 1");
    if (!other) throw new Error("no fixture");
    const res = placementResultSchema.parse(
      (await place(other.id, { pitchId: pitch1, date: "2027-01-16", time: "09:15" }).expect(200))
        .body,
    );
    expect(res.warnings.map((w) => w.message)).toEqual([
      "Waitākere Park · Pitch 1 is double-booked at Sat 16 Jan 09:15: U10 Pool A, round 1 and U10 Pool B, round 1.",
    ]);
    const first = fixture(view, "Pool A, round 1");
    const next = view.fixtures.find(
      (f) =>
        f.label === "Pool A, round 3" &&
        [f.home.id, f.away.id].some((id) => id === first.home.id || id === first.away.id),
    );
    if (!next) throw new Error("no fixture");
    const rest = placementResultSchema.parse(
      (await place(next.id, { pitchId: pitch2, date: "2027-01-16", time: "09:40" }).expect(200))
        .body,
    );
    expect(rest.warnings.map((w) => w.code)).toContain("rest-gap");
  });

  it("warns when a quarter-final starts before its pool matches end, or outside the dates", async () => {
    const qf = fixture(await schedule(), "Cup QF1");
    const res = placementResultSchema.parse(
      (await place(qf.id, { pitchId: pitch2, date: "2027-01-16", time: "08:00" }).expect(200)).body,
    );
    expect(res.warnings.map((w) => w.code)).toEqual(["before-feeder"]);
    const late = placementResultSchema.parse(
      (await place(qf.id, { pitchId: pitch2, date: "2027-01-20", time: "09:00" }).expect(200)).body,
    );
    expect(late.warnings).toEqual([
      {
        code: "outside-tournament-dates",
        message: "2027-01-20 is outside the tournament's dates (2027-01-16 to 2027-01-17).",
      },
    ]);
    // Taken off the schedule: unplaced again, the match day kept.
    const off = placementResultSchema.parse((await place(qf.id, null).expect(200)).body);
    const after = off.schedule.fixtures.find((f) => f.id === qf.id);
    expect(after?.placement).toBeNull();
    expect(after?.matchDay).toBe("2027-01-20");
  });
});

describe("public pages (J1, J3; decision 0014)", () => {
  it("show the kick-off and pitch on the team page and the matches page", async () => {
    const view = await schedule();
    const first = fixture(view, "Pool A, round 1");
    const team = await agent.get(`/t/${tournamentId}/team/${first.home.id}`).expect(200);
    expect(team.text).toContain("Sat 16 Jan, 09:00<br>Pitch 1, Waitākere Park");
    expect(team.text).not.toContain("Time and pitch to be confirmed");
    const matches = await agent.get(`/t/${tournamentId}/fixtures`).expect(200);
    expect(matches.text).toContain("Kick-off times are New Zealand time.");
    // The matches table (J10; decision 0019): time, pitch, then the match.
    expect(matches.text).toMatch(
      /<td class="tm">09:00<\/td><td class="pi">Pitch 1<\/td><td class="lb">\w+ · Pool A, round 1/,
    );
    expect(matches.text).not.toContain("Times and pitches have not been published yet.");
    expect(matches.text).toContain(`<option value="${first.placement?.pitchId}">`);

    // Filtered to one pitch, the table keeps only that pitch's matches.
    const onPitch = view.fixtures.filter((f) => f.placement?.pitchId === first.placement?.pitchId);
    const filtered = await agent
      .get(`/t/${tournamentId}/fixtures?pitch=${first.placement?.pitchId}&day=nonsense`)
      .expect(200);
    expect(filtered.text.match(/<td class="pi">/g)?.length).toBe(onPitch.length);
    expect(filtered.text).toContain(`<option value="${first.placement?.pitchId}" selected>`);
    expect(filtered.text).toContain("Show all</a>");

    // The match page: both teams, the kick-off and where (J10).
    const match = await agent.get(`/t/${tournamentId}/m/${first.id}`).expect(200);
    expect(match.text).toContain(`${first.home.name} v ${first.away.name}`);
    expect(match.text).toContain("<b>09:00</b>Sat 16 Jan");
    expect(match.text).toContain("Pitch 1, Waitākere Park");
    await agent.get(`/t/${tournamentId}/m/${first.home.id}`).expect(404);

    // Search finds the team by its club's name, with or without macrons.
    const search = await agent.get(`/t/${tournamentId}/search?q=waitakere`).expect(200);
    expect(search.text).toContain("<h2>Pitches</h2>");
  });
});

describe("placement checks (decision 0014)", () => {
  it("refuses another tournament's pitch, a bad time, and other organisers", async () => {
    const view = await schedule();
    const f = fixture(view, "Pool C, round 1");
    const other = await createTestUser(app);
    userIds.push(other.id);
    const otherAgent = await signedInAgent(app, other.email);
    const theirs = tournamentDetailSchema.parse(
      (
        await otherAgent
          .post("/api/tournaments")
          .set(SAME_ORIGIN)
          .send({ name: "Other Cup", startDate: "2027-02-01", endDate: "2027-02-02" })
          .expect(201)
      ).body,
    );
    const withVenue = tournamentDetailSchema.parse(
      (
        await otherAgent
          .post(`/api/tournaments/${theirs.id}/venues`)
          .set(SAME_ORIGIN)
          .send({ name: "Elsewhere" })
          .expect(201)
      ).body,
    );
    const theirVenue = withVenue.venues[0]?.id ?? "";
    const withPitch = tournamentDetailSchema.parse(
      (
        await otherAgent
          .post(`/api/tournaments/${theirs.id}/venues/${theirVenue}/pitches`)
          .set(SAME_ORIGIN)
          .send({ name: "Far pitch" })
          .expect(201)
      ).body,
    );
    const farPitch = withPitch.venues[0]?.pitches[0]?.id ?? "";
    const res = await place(f.id, { pitchId: farPitch, date: "2027-01-16", time: "09:00" });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("That pitch is not at this tournament.");
    await place(f.id, { pitchId: pitch1, date: "2027-01-16", time: "9am" }).expect(400);
    await otherAgent.get(`${base()}/schedule`).expect(404);
    await otherAgent
      .put(`${base()}/fixtures/${f.id}/placement`)
      .set(SAME_ORIGIN)
      .send({ placement: null })
      .expect(404);
  });

  it("keeps a pitch or venue with matches on it, and refuses to unlock a scheduled draw", async () => {
    const del = await agent
      .delete(`${base()}/venues/${venueId}/pitches/${pitch1}`)
      .set(SAME_ORIGIN)
      .expect(409);
    expect(del.body.message).toMatch(/matches are placed on Pitch 1\. Move them/);
    await agent.delete(`${base()}/venues/${venueId}`).set(SAME_ORIGIN).expect(409);
    const view = await schedule();
    const u10 = view.ageGroups[0]?.id;
    await agent.post(`${base()}/age-groups/${u10}/draw/unlock`).set(SAME_ORIGIN).expect(409);
  });
});
