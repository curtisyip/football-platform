import type { NestExpressApplication } from "@nestjs/platform-express";
import {
  bulkPreviewSchema,
  placementResultSchema,
  scheduleViewSchema,
  tournamentDetailSchema,
  type BulkInput,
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
let pitchA: string;
let pitchB: string;
let pitchC: string;
const userIds: string[] = [];
const DATE = "2027-01-16";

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
  const t = tournamentDetailSchema.parse(
    (
      await agent
        .post(`/api/tournaments/${tournamentId}/venues`)
        .set(SAME_ORIGIN)
        .send({ name: "Bulk Park" })
        .expect(201)
    ).body,
  );
  const venueId = t.venues.find((v) => v.name === "Bulk Park")?.id ?? "";
  for (const name of ["A", "B", "C"]) {
    await agent
      .post(`/api/tournaments/${tournamentId}/venues/${venueId}/pitches`)
      .set(SAME_ORIGIN)
      .send({ name })
      .expect(201);
  }
  const view = await schedule();
  [pitchA, pitchB, pitchC] = view.pitches
    .filter((p) => p.venueName === "Bulk Park")
    .map((p) => p.id) as [string, string, string];
  // Pool A's six matches: three on pitch A (09:00, 09:40, 10:20), three on pitch B.
  const poolA = view.fixtures.filter((f) => f.label.startsWith("Pool A")).slice(0, 6);
  const times = ["09:00", "09:40", "10:20"];
  for (const [i, f] of poolA.entries()) {
    await agent
      .put(`/api/tournaments/${tournamentId}/fixtures/${f.id}/placement`)
      .set(SAME_ORIGIN)
      .send({ placement: { pitchId: i < 3 ? pitchA : pitchB, date: DATE, time: times[i % 3] } })
      .expect(200);
  }
}, 60_000);

afterAll(async () => {
  await deleteTestUsers(app, userIds);
  await app.close();
});

const base = () => `/api/tournaments/${tournamentId}`;
async function schedule(): Promise<ScheduleView> {
  return scheduleViewSchema.parse((await agent.get(`${base()}/schedule`).expect(200)).body);
}
const preview = async (change: BulkInput) =>
  bulkPreviewSchema.parse(
    (await agent.post(`${base()}/schedule/bulk/preview`).set(SAME_ORIGIN).send(change).expect(200))
      .body,
  );
const apply = (change: BulkInput, token: string, notice?: string) =>
  agent
    .post(`${base()}/schedule/bulk`)
    .set(SAME_ORIGIN)
    .send({ change, token, ...(notice ? { notice } : {}) });
const onPitch = (view: ScheduleView, pitchId: string) =>
  view.fixtures
    .filter((f) => f.placement?.pitchId === pitchId)
    .map((f) => f.placement?.time)
    .sort();

describe("bulk shift (I6 to I9; decision 0015)", () => {
  const shift: BulkInput = {
    date: DATE,
    from: "09:30",
    to: "23:59",
    operation: { kind: "shift", minutes: 30, pitchId: null },
  };

  it("previews without changing anything", async () => {
    const before = await schedule();
    const p = await preview(shift);
    expect(
      p.moves.map((m) => `${m.before.pitchName} ${m.before.time}>${m.after.time}`).sort(),
    ).toEqual(["A 09:40>10:10", "A 10:20>10:50", "B 09:40>10:10", "B 10:20>10:50"]);
    expect(p.notice).toBe("Matches from 09:30 on Sat 16 Jan kick off 30 minutes later.");
    expect(onPitch(await schedule(), pitchA)).toEqual(onPitch(before, pitchA));
    expect(
      await prisma.auditEntry.count({ where: { tournamentId, action: "schedule.bulk" } }),
    ).toBe(0);
  });

  it("skips a match in progress or finished, and reports conflicts it creates", async () => {
    const view = await schedule();
    const at0940 = view.fixtures.find(
      (f) => f.placement?.pitchId === pitchA && f.placement.time === "09:40",
    );
    await agent
      .put(`${base()}/fixtures/${at0940?.id}/kick-off`)
      .set(SAME_ORIGIN)
      .send({ started: true })
      .expect(200);
    const p = await preview({
      ...shift,
      from: "09:00",
      to: "09:40",
      operation: { kind: "shift", minutes: 40, pitchId: pitchA },
    });
    expect(p.skipped).toEqual([expect.objectContaining({ reason: "in-progress" })]);
    expect(p.moves.map((m) => m.after.time)).toEqual(["09:40"]);
    // 09:00 moved to 09:40 lands on the match under way there.
    expect(p.conflicts.map((c) => c.kind)).toContain("pitch-clash");
  });

  it("applies as one logged change with one notice, and is undone by the opposite shift", async () => {
    const p = await preview(shift);
    const ids = p.moves.map((m) => m.fixtureId);
    const done = placementResultSchema.parse(
      (await apply(shift, p.token, "Matches from 09:30 kick off 30 minutes later.").expect(200))
        .body,
    );
    // The match under way at 09:40 on pitch A stays.
    expect(onPitch(done.schedule, pitchA)).toEqual(["09:00", "09:40", "10:50"]);
    expect(onPitch(done.schedule, pitchB)).toEqual(["09:00", "10:10", "10:50"]);
    const moved = done.schedule.fixtures.find((f) => f.id === ids[0]);
    expect(moved?.lastChange).toMatchObject({ kind: "RESCHEDULE", before: { time: "09:40" } });
    const entries = await prisma.auditEntry.findMany({
      where: { tournamentId, action: "schedule.bulk" },
    });
    expect(entries).toHaveLength(1);
    expect(await prisma.notice.count({ where: { tournamentId, fixtureId: null } })).toBe(1);

    // Applying the same preview again is refused: the selection has changed.
    await apply(shift, p.token).expect(409);

    const back: BulkInput = {
      ...shift,
      from: "10:00",
      operation: { kind: "shift", minutes: -30, pitchId: null },
    };
    const undo = await preview(back);
    const restored = placementResultSchema.parse((await apply(back, undo.token).expect(200)).body);
    expect(onPitch(restored.schedule, pitchB)).toEqual(["09:00", "09:40", "10:20"]);
  });
});

describe("bulk pitch move (I6; decision 0015)", () => {
  it("moves one pitch's matches to another at the same times, and back", async () => {
    const move: BulkInput = {
      date: DATE,
      from: "00:00",
      to: "23:59",
      operation: { kind: "move-pitch", fromPitchId: pitchB, toPitchId: pitchC },
    };
    const p = await preview(move);
    expect(p.notice).toBe(
      "Matches on Bulk Park · B on Sat 16 Jan move to Bulk Park · C, at the same times.",
    );
    const done = placementResultSchema.parse((await apply(move, p.token).expect(200)).body);
    expect(onPitch(done.schedule, pitchB)).toEqual([]);
    expect(onPitch(done.schedule, pitchC)).toEqual(["09:00", "09:40", "10:20"]);
    const page = await agent.get(`/t/${tournamentId}/fixtures`).expect(200);
    expect(page.text).toContain("<s>Sat 16 Jan 09:00 · B</s> Time changed");
    expect(page.text).toMatch(/<span class="tag">09:00<\/span>[^]*?<span>C<\/span><\/div><\/li>/);

    const back: BulkInput = {
      ...move,
      operation: { kind: "move-pitch", fromPitchId: pitchC, toPitchId: pitchB },
    };
    const undo = await preview(back);
    await apply(back, undo.token).expect(200);
    expect(onPitch(await schedule(), pitchB)).toEqual(["09:00", "09:40", "10:20"]);
  });

  it("refuses bad input", async () => {
    const send = (body: object) =>
      agent.post(`${base()}/schedule/bulk/preview`).set(SAME_ORIGIN).send(body);
    const range = { date: DATE, from: "09:00", to: "12:00" };
    await send({ ...range, operation: { kind: "shift", minutes: 0, pitchId: null } }).expect(400);
    await send({
      ...range,
      from: "13:00",
      operation: { kind: "shift", minutes: 5, pitchId: null },
    }).expect(400);
    await send({
      ...range,
      operation: { kind: "move-pitch", fromPitchId: pitchA, toPitchId: pitchA },
    }).expect(400);
    await send({
      ...range,
      operation: { kind: "move-pitch", fromPitchId: pitchA, toPitchId: randomUUID() },
    }).expect(400);
  });
});
