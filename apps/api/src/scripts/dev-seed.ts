/**
 * Development seed (C6): pnpm --filter @football/api build, then
 *   pnpm --filter @football/api db:seed
 * Adds a new "Dev Cup" tournament with 4 age groups of 16 invented teams for the dev
 * organiser (created if missing). Refuses to run when NODE_ENV is production.
 */
import { existsSync } from "node:fs";
import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuditModule } from "../audit/audit.module.js";
import { DatabaseModule } from "../database/database.module.js";
import { DevSeedModule } from "../dev-seed/dev-seed.module.js";
import { DevSeedService } from "../dev-seed/dev-seed.service.js";
import { DEV_DESK, DEV_ORGANISER } from "../dev-seed/seed-data.js";

@Module({ imports: [DatabaseModule, AuditModule, DevSeedModule] })
class DevSeedScriptModule {}

async function main(): Promise<void> {
  if (existsSync(".env")) process.loadEnvFile(".env");
  if (process.env.NODE_ENV === "production") {
    throw new Error("The dev seed never runs in production.");
  }
  const app = await NestFactory.createApplicationContext(DevSeedScriptModule, {
    logger: ["error"],
  });
  try {
    const summary = await app.get(DevSeedService).run({ lockDraws: true });
    console.log(
      `Seeded "${summary.tournamentName}" with ${summary.teams} teams, ${summary.fixtures} fixtures (U9 and U10 locked) and ${summary.results} results.`,
    );
    console.log(
      summary.createdOrganiser
        ? `Created ${summary.organiserEmail} with password "${DEV_ORGANISER.password}".`
        : `Added to the existing account ${summary.organiserEmail}.`,
    );
    console.log(`Desk volunteer: ${DEV_DESK.email}, same password, has access to it.`);
    console.log("Expected warnings from the messy rows:");
    for (const warning of summary.warnings) console.log(`  - ${warning}`);
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
