import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { join } from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { DataLoadModule } from "../src/data-load/data-load.module.js";
import { DataLoadService, type LoadReport } from "../src/data-load/data-load.service.js";
import { readInput } from "../src/data-load/input.js";
import { formatReport, isClean } from "../src/data-load/report.js";
import { PrismaService } from "../src/database/prisma.service.js";
import { createTestUser, deleteTestUsers } from "./support/app.js";

// Two real 2026 events' own structures through the data load (C7; decision 0012): the
// Cambridge Cup and the Auckland Champions Cup, 8th Grade Mixed in each. The input in
// fixtures/cambridge-cup-2026 and fixtures/auckland-champions-cup-2026 comes from their
// published results (team and club names and scores only); the reference is every
// published table and the Cup Final.

let app: NestExpressApplication;
let organiserEmail = "";
const userIds: string[] = [];

const load = (folder: string, name: string, start: string, end: string) =>
  app.get(DataLoadService).run(readInput(join(__dirname, "fixtures", folder)), {
    organiserEmail,
    name,
    startDate: start,
    endDate: end,
  });

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule, DataLoadModule],
  }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  await app.init();
  const organiser = await createTestUser(app);
  userIds.push(organiser.id);
  organiserEmail = organiser.email;
}, 60_000);

afterAll(async () => {
  await deleteTestUsers(app, userIds);
  await app.close();
});

const page = async (path: string) =>
  (await request(app.getHttpServer()).get(path).expect(200)).text;

describe("the 2026 Cambridge Cup, 8th Grade Mixed (decision 0012)", () => {
  let report: LoadReport;
  beforeAll(async () => {
    report = await load(
      "cambridge-cup-2026",
      "Cambridge Cup 2026 replay",
      "2026-10-24",
      "2026-10-26",
    );
  }, 300_000);

  it("plays two groups of 4, then a Cup group and a Plate group, each with a final", async () => {
    const prisma = app.get(PrismaService);
    const ag = await prisma.ageGroup.findFirstOrThrow({
      where: { tournamentId: report.tournamentId },
      include: { pools: { orderBy: { sortOrder: "asc" } } },
    });
    expect(ag.customStructure).toBe(true);
    expect(ag.pools.map((p) => p.name)).toEqual(["A", "B", "CUP", "PLATE"]);
    // 6 in each of four groups of 4, and two finals: the published 26 games.
    expect(report.ageGroups[0]).toMatchObject({ teams: 8, fixtures: 26, resultsApplied: 26 });
  });

  it("matches every published game to a generated fixture, including the rematches", () => {
    const [a] = report.ageGroups;
    expect(a?.unmatchedRows).toEqual([]);
    expect(a?.fixturesWithoutRow).toEqual([]);
    expect(a?.ties).toEqual([]);
  });

  it("reproduces every published table and the Cup Final (the correctness gate)", () => {
    const [a] = report.ageGroups;
    expect(a?.differences).toEqual([]);
    expect(a?.referenceChecked).toBe(4 * 4 + 2);
    expect(isClean(report)).toBe(true);
  });

  it("warns about the similar club names, never blocking (D6)", () => {
    expect(report.warnings.join("\n")).toMatch(/Cambridge F/);
  });

  it("shows each stage and the Plate final on the public site (J1)", async () => {
    const prisma = app.get(PrismaService);
    const ag = await prisma.ageGroup.findFirstOrThrow({
      where: { tournamentId: report.tournamentId },
    });
    const base = `/t/${report.tournamentId}/a/${ag.id}`;
    const home = await page(base);
    expect(home).toContain("Cup Group");
    expect(home).toContain("Plate Group");
    expect(home).toMatch(/1st<\/span><span><a [^>]+>Omokoroa football club<\/a>/);
    expect(home).toMatch(/2nd<\/span><span><a [^>]+>Warkworth AFC<\/a>/);
    const plate = await page(`${base}/playoff-b`);
    expect(plate).toContain("Plate Final");
    expect(plate).toContain("Taupo AFC");
  });

  it("writes the report", () => {
    expect(formatReport(report)).toContain("8 teams, 26 generated fixtures, 26 results applied.");
  });
});

describe("the 2026 Auckland Champions Cup, 8th Grade Mixed (decision 0012)", () => {
  let report: LoadReport;
  beforeAll(async () => {
    report = await load(
      "auckland-champions-cup-2026",
      "Auckland Champions Cup 2026 replay",
      "2026-09-25",
      "2026-09-27",
    );
  }, 300_000);

  it("plays one group of 6, then the Cup Final and two placing games", () => {
    // 15 group games, the final and the placing games: the published 18 games.
    expect(report.ageGroups[0]).toMatchObject({ teams: 6, fixtures: 18, resultsApplied: 18 });
    const [a] = report.ageGroups;
    expect(a?.unmatchedRows).toEqual([]);
    expect(a?.fixturesWithoutRow).toEqual([]);
  });

  it("reproduces the published table and the Cup Final (the correctness gate)", () => {
    const [a] = report.ageGroups;
    expect(a?.differences).toEqual([]);
    // Hibiscus Coast and Kerikeri are level on points: goal difference comes before
    // head-to-head, as published (H1).
    expect(a?.referenceChecked).toBe(6 + 2);
    expect(isClean(report)).toBe(true);
  });
});
