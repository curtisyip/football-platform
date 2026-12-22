/**
 * The one-off data load (C7; decision 0010; format in docs/data-load.md):
 *   pnpm build, then
 *   pnpm --filter @football/api data:load --dir <folder> --organiser <email> \
 *     --name "Elite Cup 2026 (shadow)" --start 2026-04-11 --end 2026-04-13 [--report <file>]
 * Reads teams.csv, matches.csv and, if present, reference.csv, rules.json and
 * structures.json from the folder, checks every row first, then creates a new tournament
 * for the organiser, loads teams and pools (or each age group's own structure), locks each
 * draw, applies the results and prints the report. Each run
 * adds a new tournament; nothing is deleted. Exits 1 when the input has problems, 2 when
 * the report shows mismatches or differences.
 */
import { existsSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuditModule } from "../audit/audit.module.js";
import { DataLoadModule } from "../data-load/data-load.module.js";
import { DataLoadService } from "../data-load/data-load.service.js";
import { InputError, readInput } from "../data-load/input.js";
import { formatReport, isClean } from "../data-load/report.js";
import { DatabaseModule } from "../database/database.module.js";

@Module({ imports: [DatabaseModule, AuditModule, DataLoadModule] })
class DataLoadScriptModule {}

const USAGE = `Usage: data:load --dir <folder> --organiser <email> --name <tournament name> --start <YYYY-MM-DD> --end <YYYY-MM-DD> [--report <file>]`;

async function main(): Promise<void> {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const { values } = parseArgs({
    options: {
      dir: { type: "string" },
      organiser: { type: "string" },
      name: { type: "string" },
      start: { type: "string" },
      end: { type: "string" },
      report: { type: "string" },
    },
  });
  const { dir, organiser, name, start, end } = values;
  if (!dir || !organiser || !name || !start || !end) {
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }
  // Check the whole input before touching the database.
  const input = readInput(dir);
  const app = await NestFactory.createApplicationContext(DataLoadScriptModule, {
    logger: ["error"],
  });
  try {
    const report = await app
      .get(DataLoadService)
      .run(input, { organiserEmail: organiser, name, startDate: start, endDate: end });
    const text = formatReport(report);
    console.log(text);
    if (values.report) writeFileSync(values.report, `${text}\n`);
    if (!isClean(report)) process.exitCode = 2;
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(
    error instanceof InputError || error instanceof Error ? error.message : String(error),
  );
  process.exitCode = 1;
});
