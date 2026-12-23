import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import {
  ageGroupChangeResultSchema,
  ageGroupDetailSchema,
  deskViewSchema,
  type AgeGroupDetail,
} from "@football/schemas";
import { join } from "node:path";
import request, { type Agent } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/configure-app.js";
import { DataLoadModule } from "../src/data-load/data-load.module.js";
import { DataLoadService, type LoadReport } from "../src/data-load/data-load.service.js";
import { readInput } from "../src/data-load/input.js";
import { formatReport, isClean } from "../src/data-load/report.js";
import { PrismaService } from "../src/database/prisma.service.js";
import { SAME_ORIGIN, createTestUser, deleteTestUsers, signedInAgent } from "./support/app.js";

// A league through the data load (C7; decision 0012 §7): the 2026 Academy Premier League,
// U10. North and South leagues of 8 played on Sundays over six weeks, then a finals day:
// the APL Cup (quarter-finals, semi-finals, final) and Playoff B's two inter-zonal ranking
// brackets. The input in fixtures/apl-2026 comes from the published results (team and
// club names, scores and dates only); the reference is both league tables and the final.

let app: NestExpressApplication;
let report: LoadReport;
let organiser: Agent;
let ageGroupId = "";
const userIds: string[] = [];

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule, DataLoadModule],
  }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app);
  await app.init();
  const user = await createTestUser(app);
  userIds.push(user.id);
  report = await app.get(DataLoadService).run(readInput(join(__dirname, "fixtures/apl-2026")), {
    organiserEmail: user.email,
    name: "APL 2026 replay",
    startDate: "2026-02-15",
    endDate: "2026-03-29",
  });
  organiser = await signedInAgent(app, user.email);
  const ag = await app.get(PrismaService).ageGroup.findFirstOrThrow({
    where: { tournamentId: report.tournamentId },
  });
  ageGroupId = ag.id;
}, 300_000);

afterAll(async () => {
  await deleteTestUsers(app, userIds);
  await app.close();
});

const base = () => `/api/tournaments/${report.tournamentId}/age-groups/${ageGroupId}`;
const detail = async (): Promise<AgeGroupDetail> =>
  ageGroupDetailSchema.parse((await organiser.get(base()).expect(200)).body);

describe("the 2026 Academy Premier League, U10 (decision 0012 §7)", () => {
  it("plays both leagues, the APL Cup and Playoff B: the published 69 games", () => {
    const [a] = report.ageGroups;
    expect(a).toMatchObject({ teams: 16, fixtures: 28 + 28 + 7 + 6, resultsApplied: 69 });
    expect(a?.unmatchedRows).toEqual([]);
    expect(a?.fixturesWithoutRow).toEqual([]);
    expect(a?.ties).toEqual([]);
  });

  it("reproduces both league tables and the APL Cup final (the correctness gate)", () => {
    const [a] = report.ageGroups;
    expect(a?.differences).toEqual([]);
    expect(a?.referenceChecked).toBe(8 + 8 + 2);
    expect(isClean(report)).toBe(true);
  });

  it("gives every match its published day", async () => {
    expect(report.ageGroups[0]?.matchDays).toBe(69);
    expect(formatReport(report)).toContain("69 results applied, 69 match days given.");
    const desk = deskViewSchema.parse(
      (await organiser.get(`/api/tournaments/${report.tournamentId}/desk`).expect(200)).body,
    );
    const days = new Map<string, number>();
    for (const f of desk.fixtures)
      days.set(f.matchDay ?? "none", (days.get(f.matchDay ?? "none") ?? 0) + 1);
    // Six league Sundays, two of them double rounds, then the finals day.
    expect([...days].sort()).toEqual([
      ["2026-02-15", 8],
      ["2026-02-22", 8],
      ["2026-03-01", 12],
      ["2026-03-08", 8],
      ["2026-03-15", 12],
      ["2026-03-22", 8],
      ["2026-03-29", 13],
    ]);
  });

  it("lists the rounds and matches to date, with the days they share", async () => {
    const a = await detail();
    const finals = a.matchDays.filter((s) => s.stage !== "Group play");
    expect(finals.map((s) => [s.label, s.fixtureIds.length, s.date, s.mixed])).toEqual([
      ["APL Cup", 7, "2026-03-29", false],
      ["Inter-zonal Ranking Games A", 3, "2026-03-29", false],
      ["Inter-zonal Ranking Games B", 3, "2026-03-29", false],
    ]);
    // The league's own weeks do not follow the generated rounds, so a round's days differ.
    const rounds = a.matchDays.filter((s) => s.stage === "Group play");
    expect(rounds).toHaveLength(7);
    expect(rounds.every((s) => s.fixtureIds.length === 8)).toBe(true);
  });

  it("lists every match by day on the public site", async () => {
    const page = (
      await request(app.getHttpServer()).get(`/t/${report.tournamentId}/fixtures`).expect(200)
    ).text;
    const order = [
      "Sun 15 Feb",
      "Sun 22 Feb",
      "Sun 1 Mar",
      "Sun 8 Mar",
      "Sun 15 Mar",
      "Sun 22 Mar",
      "Sun 29 Mar",
    ];
    const at = order.map((d) => page.indexOf(`>${d}</h2>`));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((x, y) => x - y)).toEqual(at);
    expect(page).not.toContain("Date to be confirmed");
    const team = await app.get(PrismaService).teamEntry.findFirstOrThrow({
      where: { ageGroupId, name: "Hedgehog Football Academy" },
    });
    const teamPage = (
      await request(app.getHttpServer())
        .get(`/t/${report.tournamentId}/team/${team.id}`)
        .expect(200)
    ).text;
    // Each match card names the match, then its day (decision 0019).
    expect(teamPage).toMatch(/<span>South League, round \d+<\/span><span>Sun 15 Feb<\/span>/);
    expect(teamPage).toContain("<span>APL Cup final</span><span>Sun 29 Mar</span>");
  });
});

describe("setting match days (decision 0012 §7)", () => {
  it("sets and clears a day, audited, with a warning outside the tournament's dates", async () => {
    const before = await detail();
    const slot = before.matchDays.find((s) => s.label === "APL Cup");
    if (!slot) throw new Error("no APL Cup slot");
    let res = await organiser
      .put(`${base()}/match-days`)
      .set(SAME_ORIGIN)
      .send({ fixtureIds: slot.fixtureIds, date: "2026-04-05" })
      .expect(200);
    let result = ageGroupChangeResultSchema.parse(res.body);
    expect(result.warnings).toEqual([
      {
        code: "outside-tournament-dates",
        message: "2026-04-05 is outside the tournament's dates (2026-02-15 to 2026-03-29).",
      },
    ]);
    expect(result.ageGroup.matchDays.find((s) => s.key === slot.key)?.date).toBe("2026-04-05");

    res = await organiser
      .put(`${base()}/match-days`)
      .set(SAME_ORIGIN)
      .send({ fixtureIds: slot.fixtureIds.slice(0, 1), date: null })
      .expect(200);
    result = ageGroupChangeResultSchema.parse(res.body);
    expect(result.warnings).toEqual([]);
    expect(result.ageGroup.matchDays.find((s) => s.key === slot.key)).toMatchObject({
      date: null,
      mixed: true,
    });
    const audit = await app.get(PrismaService).auditEntry.findMany({
      where: { tournamentId: report.tournamentId, action: "fixture.match-day" },
    });
    // One per day from the data load (7), and the two changes here.
    expect(audit).toHaveLength(7 + 2);
  });

  it("refuses bad input and matches from another age group", async () => {
    await organiser
      .put(`${base()}/match-days`)
      .set(SAME_ORIGIN)
      .send({ fixtureIds: [], date: "2026-03-01" })
      .expect(400);
    await organiser
      .put(`${base()}/match-days`)
      .set(SAME_ORIGIN)
      .send({ fixtureIds: ["01900000-0000-7000-8000-000000000000"], date: "1 March" })
      .expect(400);
    const res = await organiser
      .put(`${base()}/match-days`)
      .set(SAME_ORIGIN)
      .send({ fixtureIds: ["01900000-0000-7000-8000-000000000000"], date: "2026-03-01" })
      .expect(400);
    expect(res.body.message).toBe("Some of these matches are not in U10.");
  });

  it("keeps the draw locked while matches have match days (decision 0005 §4)", async () => {
    const res = await organiser.post(`${base()}/draw/unlock`).set(SAME_ORIGIN).expect(409);
    expect(res.body.message).toBe(
      "The draw cannot be unlocked because some matches have kicked off, have a match day or have a result.",
    );
  });
});
