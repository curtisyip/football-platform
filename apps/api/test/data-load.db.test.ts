import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { DataLoadModule } from "../src/data-load/data-load.module.js";
import { DataLoadService, type LoadReport } from "../src/data-load/data-load.service.js";
import { readInput } from "../src/data-load/input.js";
import { formatReport, isClean } from "../src/data-load/report.js";
import { PrismaService } from "../src/database/prisma.service.js";
import { createTestUser, deleteTestUsers } from "./support/app.js";

// The one-off data load (C7; decision 0010) on an invented age group, provisional until the
// organiser's Elite Cup data arrives. Team "A1" is seeded first in Pool A, and so on; in
// every pool match the better seed wins 2-1, so each pool finishes in seed order.

const POOLS = ["A", "B", "C", "D"];
const team = (pool: string, n: number) => `${pool}${n} Rangers`;

let app: NestExpressApplication;
let dir: string;
let report: LoadReport;
const userIds: string[] = [];

function writeInput(): void {
  const teams = ["age_group,pool,club,team,seed,contact_name,contact_email"];
  for (const pool of POOLS) {
    for (let n = 1; n <= 4; n++) {
      // Two clubs with names that differ only in punctuation: a similar-club warning.
      const club = pool === "D" && n === 4 ? "Club A.1" : `Club ${pool}${n}`;
      teams.push(`U10,Pool ${pool},${club},${team(pool, n)},,Pat Coach,pat@example.test`);
    }
  }
  const matches = [
    "age_group,stage,label,home,away,home_goals,away_goals,decided_by,home_penalties,away_penalties",
  ];
  for (const pool of POOLS) {
    for (let i = 1; i <= 4; i++) {
      for (let j = i + 1; j <= 4; j++) {
        // One row written the other way round, with its score turned round too.
        if (pool === "B" && i === 1 && j === 2) {
          matches.push(`U10,Pool,,${team(pool, j)},${team(pool, i)},1,2,,,`);
        } else {
          matches.push(`U10,Pool,,${team(pool, i)},${team(pool, j)},2,1,,,`);
        }
      }
    }
  }
  // Teams from different pools never meet in the pool stage.
  matches.push(`U10,Pool,Friendly,${team("A", 1)},${team("B", 1)},0,0,,,`);
  // Cup quarter-finals (default seeding: A1-B2, C1-D2, B1-A2, D1-C2), QF3 on penalties.
  matches.push(`U10,Cup,QF1,${team("A", 1)},${team("B", 2)},1,0,,,`);
  matches.push(`U10,Cup,QF2,${team("C", 1)},${team("D", 2)},3,0,,,`);
  matches.push(`U10,Cup,QF3,${team("B", 1)},${team("A", 2)},1,1,penalties,4,3`);
  matches.push(`U10,Cup,QF4,${team("D", 1)},${team("C", 2)},2,0,,,`);
  // Semi-final 1 (winners of QF1 and QF2), written with home and away swapped.
  matches.push(`U10,Cup,SF1,${team("C", 1)},${team("A", 1)},0,2,,,`);
  // The final cannot be matched: semi-final 2 has no result.
  matches.push(`U10,Cup,Final,${team("A", 1)},${team("D", 1)},1,0,,,`);

  const reference = ["age_group,table,position,team"];
  for (let n = 1; n <= 4; n++) reference.push(`U10,Pool A,${n},${team("A", n)}`);
  // A deliberate difference: the reference has Pool B's 3rd and 4th the other way round.
  reference.push(`U10,Pool B,3,${team("B", 4)}`, `U10,Pool B,4,${team("B", 3)}`);

  writeFileSync(join(dir, "teams.csv"), `${teams.join("\n")}\n`);
  writeFileSync(join(dir, "matches.csv"), `${matches.join("\n")}\n`);
  writeFileSync(join(dir, "reference.csv"), `${reference.join("\n")}\n`);
}

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule, DataLoadModule],
  }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  await app.init();
  const organiser = await createTestUser(app);
  userIds.push(organiser.id);
  dir = mkdtempSync(join(tmpdir(), "data-load-"));
  writeInput();
  report = await app.get(DataLoadService).run(readInput(dir), {
    organiserEmail: organiser.email,
    name: "Shadow Cup",
    startDate: "2027-04-10",
    endDate: "2027-04-11",
  });
}, 120_000);

afterAll(async () => {
  await deleteTestUsers(app, userIds);
  await app.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("the data load (C7)", () => {
  it("loads the teams, locks the draw and applies every matching result", () => {
    const u10 = report.ageGroups[0];
    expect(report.ageGroups).toHaveLength(1);
    expect(u10?.teams).toBe(16);
    expect(u10?.fixtures).toBe(48);
    expect(u10?.resultsApplied).toBe(24 + 4 + 1);
  });

  it("reports rows that match no generated fixture, with their line numbers", () => {
    expect(report.ageGroups[0]?.unmatchedRows).toEqual([
      "matches.csv line 26 (Friendly), A1 Rangers v B1 Rangers: no pool match between them (are they in the same pool? is it a repeat?).",
      "matches.csv line 32 (Final), A1 Rangers v D1 Rangers: no Cup match between them after the earlier results.",
    ]);
  });

  it("reports generated fixtures with no row", () => {
    const missing = report.ageGroups[0]?.fixturesWithoutRow ?? [];
    expect(missing).toHaveLength(48 - 24 - 5);
    expect(missing).toContain("Cup SF2: B1 Rangers v D1 Rangers");
    expect(missing).toContain("Cup final: A1 Rangers v Winner Cup SF2");
  });

  it("applies rows written the other way round, turned round, and says so", async () => {
    expect(report.ageGroups[0]?.swapped).toEqual([
      "matches.csv line 8, B2 Rangers v B1 Rangers is Pool B, round 1: B1 Rangers v B2 Rangers",
      "matches.csv line 31 (SF1), C1 Rangers v A1 Rangers is Cup SF1: A1 Rangers v C1 Rangers",
    ]);
    const prisma = app.get(PrismaService);
    const sf1 = await prisma.fixture.findFirstOrThrow({
      where: { code: "CUP-SF1", ageGroup: { tournamentId: report.tournamentId } },
      include: { result: true },
    });
    expect([sf1.result?.homeGoals, sf1.result?.awayGoals]).toEqual([2, 0]);
  });

  it("checks our positions against the reference (the correctness gate)", () => {
    const u10 = report.ageGroups[0];
    expect(u10?.referenceChecked).toBe(6);
    expect(u10?.differences).toEqual([
      "Pool B position 3: reference B4 Rangers, ours B3 Rangers.",
      "Pool B position 4: reference B3 Rangers, ours B4 Rangers.",
    ]);
    expect(isClean(report)).toBe(false);
  });

  it("keeps the never-blocking warnings and writes a readable report", () => {
    expect(report.warnings.some((w) => w.includes("Club A.1"))).toBe(true);
    const text = formatReport(report);
    expect(text).toContain("# Data load: Shadow Cup");
    expect(text).toContain("16 teams, 48 generated fixtures, 29 results applied.");
    expect(text).toContain("### Correctness gate (6 reference positions checked)");
  });
});
