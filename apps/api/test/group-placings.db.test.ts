import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { join } from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { DataLoadModule } from "../src/data-load/data-load.module.js";
import { DataLoadService, type LoadReport } from "../src/data-load/data-load.service.js";
import { readInput } from "../src/data-load/input.js";
import { PrismaService } from "../src/database/prisma.service.js";
import { createTestUser, deleteTestUsers } from "./support/app.js";

// One group of 8, then placing matches (B2, E2; decision 0011): the format in the 2027
// Elite Cup rules. Invented data (provisional): in the group the better-numbered team
// always wins, so the table is Kauri 1 to 8 (Kauri 7 beats Kauri 8 in a shoot-out after
// 0-0); the lower team wins every placing match.

let app: NestExpressApplication;
let report: LoadReport;
const userIds: string[] = [];

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule, DataLoadModule],
  }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  await app.init();
  const organiser = await createTestUser(app);
  userIds.push(organiser.id);
  report = await app
    .get(DataLoadService)
    .run(readInput(join(__dirname, "fixtures/group-placings")), {
      organiserEmail: organiser.email,
      name: "Placing matches",
      startDate: "2027-01-22",
      endDate: "2027-01-24",
    });
}, 120_000);

afterAll(async () => {
  await deleteTestUsers(app, userIds);
  await app.close();
});

describe("one group, then placing matches (decision 0011)", () => {
  it("creates the age group in the placing-match format", async () => {
    const group = await app.get(PrismaService).ageGroup.findFirstOrThrow({
      where: { tournamentId: report.tournamentId },
    });
    expect(group.format).toBe("GROUP_ROUND_ROBIN_PLACINGS");
  });

  it("generates 28 group matches and 4 placing matches: 8 games a team", async () => {
    const [a] = report.ageGroups;
    expect([a?.teams, a?.fixtures, a?.resultsApplied]).toEqual([8, 28 + 4, 32]);
    expect(a?.fixturesWithoutRow).toEqual([]);
    expect(a?.unmatchedRows).toEqual([]);
    const fixtures = await app.get(PrismaService).fixture.findMany({
      where: { ageGroup: { tournamentId: report.tournamentId }, stage: "CUP" },
      orderBy: { sequence: "asc" },
    });
    expect(fixtures.map((f) => [f.code, f.label, f.homeSource, f.awaySource])).toEqual([
      ["CUP-F", "Final", "A1", "A2"],
      ["CUP-P3", "3rd place", "A3", "A4"],
      ["CUP-P5", "5th place", "A5", "A6"],
      ["CUP-P7", "7th place", "A7", "A8"],
    ]);
  });

  it("plays a level group match as a shoot-out, 3 points and one extra goal to the winner (decision 0011 §4)", async () => {
    const prisma = app.get(PrismaService);
    const t = await prisma.tournament.findUniqueOrThrow({ where: { id: report.tournamentId } });
    expect(t.poolShootOuts).toBe(true);
    expect(report.warnings).toContain(
      "Some pool matches went to a shoot-out, so level pool matches go to a shoot-out in this tournament (the default points: 3 to the winner, 0 to the loser).",
    );
    const result = await prisma.result.findFirstOrThrow({
      where: {
        fixture: { ageGroup: { tournamentId: report.tournamentId }, stage: "POOL" },
        decidedBy: "PENALTIES",
      },
    });
    expect([
      result.homeGoals,
      result.awayGoals,
      result.homePenalties,
      result.awayPenalties,
    ]).toEqual([0, 0, 5, 4]);
  });

  it("places every team by its placing match (the correctness gate)", () => {
    const [a] = report.ageGroups;
    expect(a?.differences).toEqual([]);
    expect(a?.referenceChecked).toBe(8 + 8);
  });

  it("lists the placing matches and the placings on the public site (J1)", async () => {
    const group = await app.get(PrismaService).ageGroup.findFirstOrThrow({
      where: { tournamentId: report.tournamentId },
    });
    const get = (path: string) => request(app.getHttpServer()).get(path).expect(200);
    const page = (await get(`/t/${report.tournamentId}/a/${group.id}`)).text;
    expect(page).toContain(">Placing matches</a>");
    expect(page).toMatch(/1st<\/span><span><a [^>]+>Kauri 2<\/a>/);
    expect(page).toMatch(/8th<\/span><span><a [^>]+>Kauri 7<\/a>/);
    const placings = (await get(`/t/${report.tournamentId}/a/${group.id}/cup`)).text;
    expect(placings).toContain("3rd place");
    expect(placings).toContain("7th place");
    expect(placings).not.toContain("Quarter-finals");
  });
});
