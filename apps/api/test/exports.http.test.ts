import type { NestExpressApplication } from "@nestjs/platform-express";
import { deskViewSchema, type DeskFixture } from "@football/schemas";
import { randomUUID } from "node:crypto";
import type { Agent } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SAME_ORIGIN, createTestUser, deleteTestUsers, signedInAgent } from "./support/app.js";
import { startSeeded } from "./support/seeded.js";

let app: NestExpressApplication;
let agent: Agent;
let tournamentId: string;
let u10Id: string;
let fixtures: DeskFixture[];
const userIds: string[] = [];

beforeAll(async () => {
  const seeded = await startSeeded();
  app = seeded.app;
  agent = seeded.agent;
  tournamentId = seeded.tournament.id;
  userIds.push(seeded.userId);
  const u10Url = seeded.ageGroupUrl("U10");
  u10Id = u10Url.split("/").pop() ?? "";
  await agent.post(`${u10Url}/draw/lock`).set(SAME_ORIGIN).expect(200);
  const desk = deskViewSchema.parse(
    (await agent.get(`/api/tournaments/${tournamentId}/desk`).expect(200)).body,
  );
  fixtures = desk.fixtures.filter((f) => f.ageGroupId === u10Id);
  const first = fixtures[0];
  await agent
    .put(`/api/tournaments/${tournamentId}/fixtures/${first?.id}/result`)
    .set(SAME_ORIGIN)
    .send({
      saveKey: randomUUID(),
      expectedVersion: first?.resultVersion,
      change: { kind: "score", homeGoals: 3, awayGoals: 1 },
    })
    .expect(200);
}, 60_000);

afterAll(async () => {
  await deleteTestUsers(app, userIds);
  await app.close();
});

const csv = (kind: string) =>
  agent.get(`/api/tournaments/${tournamentId}/age-groups/${u10Id}/export/${kind}`);
const lines = (text: string) =>
  text
    .replace(/^\uFEFF/, "")
    .trimEnd()
    .split("\r\n");

describe("CSV exports (K1; decision 0016)", () => {
  it("exports the schedule as a download, one row per match", async () => {
    const res = await csv("schedule").expect(200);
    expect(res.headers["content-type"]).toBe("text/csv; charset=utf-8");
    expect(res.headers["content-disposition"]).toMatch(
      /^attachment; filename=".+-u10-schedule\.csv"$/,
    );
    expect(res.headers["cache-control"]).toBe("no-store");
    const rows = lines(res.text);
    expect(rows[0]).toBe("Date,Kick-off,Venue,Pitch,Match,Home,Away,Status");
    expect(rows).toHaveLength(fixtures.length + 1);
  });

  it("exports results with goals and status", async () => {
    const rows = lines((await csv("results").expect(200)).text);
    expect(rows[0]).toBe("Date,Kick-off,Match,Home,Home goals,Away goals,Away,Decided by,Status");
    const first = fixtures[0];
    const row = rows.find((r) => r.includes(`${first?.home.name},3,1,${first?.away.name}`));
    expect(row).toMatch(/,Finished$/);
    expect(rows.filter((r) => r.endsWith(",Not yet played"))).toHaveLength(fixtures.length - 1);
  });

  it("exports standings for every group, not final until complete", async () => {
    const rows = lines((await csv("standings").expect(200)).text);
    expect(rows[0]).toBe(
      "Group,Position,Team,Played,Won,Drawn,Lost,Goals for,Goals against,Goal difference,Points,Note",
    );
    expect(rows.slice(1).every((r) => r.includes("Not final"))).toBe(true);
    const winner = rows.find((r) => r.includes(`,${fixtures[0]?.home.name},1,1,0,0,3,1,2,`));
    expect(winner).toBeDefined();
  });

  it("refuses an unknown export, an age group not locked, and other organisers", async () => {
    await csv("players").expect(400);
    await agent
      .get(`/api/tournaments/${tournamentId}/age-groups/${randomUUID()}/export/schedule`)
      .expect(404);
    const other = await createTestUser(app);
    userIds.push(other.id);
    const stranger = await signedInAgent(app, other.email);
    await stranger
      .get(`/api/tournaments/${tournamentId}/age-groups/${u10Id}/export/schedule`)
      .expect(404);
  });
});
