import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { join } from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { DataLoadModule } from "../src/data-load/data-load.module.js";
import { DataLoadService, type LoadReport } from "../src/data-load/data-load.service.js";
import { readInput } from "../src/data-load/input.js";
import { formatReport } from "../src/data-load/report.js";
import { PrismaService } from "../src/database/prisma.service.js";
import { createTestUser, deleteTestUsers } from "./support/app.js";

// The real 2026 Elite Cup through the data load (C7; decision 0011): three age groups,
// each one group then a final. The input in fixtures/elite-2026 comes from the event's
// published results; the reference is its published tables and finals.

let app: NestExpressApplication;
let report: LoadReport;
const userIds: string[] = [];
const ageGroup = (name: string) => report.ageGroups.find((a) => a.name === name);

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule, DataLoadModule],
  }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  await app.init();
  const organiser = await createTestUser(app);
  userIds.push(organiser.id);
  report = await app.get(DataLoadService).run(readInput(join(__dirname, "fixtures/elite-2026")), {
    organiserEmail: organiser.email,
    name: "Elite Cup 2026 replay",
    startDate: "2026-01-19",
    endDate: "2026-01-21",
  });
}, 300_000);

afterAll(async () => {
  await deleteTestUsers(app, userIds);
  await app.close();
});

describe("the 2026 Elite Cup replayed (C7; decision 0011)", () => {
  it("creates each age group in one group, then a final", async () => {
    const prisma = app.get(PrismaService);
    const groups = await prisma.ageGroup.findMany({
      where: { tournamentId: report.tournamentId },
      include: { pools: true },
      orderBy: { name: "asc" },
    });
    expect(groups.map((g) => [g.name, g.format, g.pools.map((p) => p.name)])).toEqual([
      ["Elite Group A & B", "GROUP_ROUND_ROBIN_FINAL", ["A"]],
      ["Elite Group C", "GROUP_ROUND_ROBIN_FINAL", ["A"]],
      ["Elite Group D", "GROUP_ROUND_ROBIN_FINAL", ["A"]],
    ]);
  });

  it("generates every group match and the final, and matches every row to one", () => {
    expect(report.ageGroups.map((a) => [a.name, a.teams, a.fixtures])).toEqual([
      ["Elite Group A & B", 9, 36 + 1],
      ["Elite Group C", 10, 45 + 1],
      ["Elite Group D", 10, 45 + 1],
    ]);
    for (const a of report.ageGroups) expect(a.fixturesWithoutRow).toEqual([]);
  });

  it("reproduces every published table and final placing (the correctness gate)", () => {
    for (const a of report.ageGroups) expect(a.differences).toEqual([]);
    expect(ageGroup("Elite Group C")?.referenceChecked).toBe(10 + 10);
    expect(ageGroup("Elite Group D")?.referenceChecked).toBe(10 + 10);
    // A & B: no 1st and 2nd in the reference: its final shows no winner, an incomplete result (below).
    expect(ageGroup("Elite Group A & B")?.referenceChecked).toBe(9 + 7);
  });

  it("applies every result but the A & B final, shown 0-0 with no winner (incomplete)", () => {
    expect(ageGroup("Elite Group C")?.resultsApplied).toBe(46);
    expect(ageGroup("Elite Group D")?.resultsApplied).toBe(46);
    expect(ageGroup("Elite Group A & B")?.resultsApplied).toBe(36);
    expect(ageGroup("Elite Group C")?.unmatchedRows).toEqual([]);
    expect(ageGroup("Elite Group D")?.unmatchedRows).toEqual([]);
    const [unapplied, ...rest] = ageGroup("Elite Group A & B")?.unmatchedRows ?? [];
    expect(rest).toEqual([]);
    expect(unapplied).toMatch(
      /^matches\.csv line \d+ \(Final, .*\), AIFC Elite Group A White v The Pro Project Elite Group A Black: not applied: A knockout match needs a winner/,
    );
  });

  it("shows the group and the final on the public site (J1)", async () => {
    const prisma = app.get(PrismaService);
    const d = await prisma.ageGroup.findFirstOrThrow({
      where: { tournamentId: report.tournamentId, name: "Elite Group D" },
    });
    const get = (path: string) => request(app.getHttpServer()).get(path).expect(200);
    const page = (await get(`/t/${report.tournamentId}/a/${d.id}`)).text;
    expect(page).toContain(">Final</a>");
    expect(page).not.toContain(">Plate</a>");
    expect(page).toContain("results, standings and the Final.");
    expect(page).toMatch(/1st<\/span><span><a [^>]+>FFC<\/a>/);
    expect(page).toMatch(/2nd<\/span><span><a [^>]+>90\+ Gold<\/a>/);
    expect(page).toMatch(/10th<\/span><span><a [^>]+>Wynrs NZ<\/a>/);
    const final = (await get(`/t/${report.tournamentId}/a/${d.id}/cup`)).text;
    expect(final).toContain("90+ Gold");
    expect(final).toContain("FFC");
  });

  it("writes the report", () => {
    const text = formatReport(report);
    expect(text).toContain("# Data load: Elite Cup 2026 replay");
    expect(text).toContain("10 teams, 46 generated fixtures, 46 results applied.");
  });
});
