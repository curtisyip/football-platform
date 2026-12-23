import { Module } from "@nestjs/common";
import { AccountsModule } from "./accounts/accounts.module.js";
import { AgeGroupsModule } from "./age-groups/age-groups.module.js";
import { AuditModule } from "./audit/audit.module.js";
import { AuthModule } from "./auth/auth.module.js";
import { DatabaseModule } from "./database/database.module.js";
import { DrawModule } from "./draw/draw.module.js";
import { ExportsModule } from "./exports/exports.module.js";
import { SchedulingModule } from "./scheduling/scheduling.module.js";
import { HealthModule } from "./health/health.module.js";
import { ResultsModule } from "./results/results.module.js";
import { PublicSiteModule } from "./public-site/public-site.module.js";
import { RefereesModule } from "./referees/referees.module.js";
import { SquadsModule } from "./squads/squads.module.js";
import { TeamsModule } from "./teams/teams.module.js";
import { TournamentsModule } from "./tournaments/tournaments.module.js";

@Module({
  imports: [
    DatabaseModule,
    AuditModule,
    AccountsModule,
    AuthModule,
    HealthModule,
    PublicSiteModule,
    TournamentsModule,
    AgeGroupsModule,
    TeamsModule,
    SquadsModule,
    RefereesModule,
    DrawModule,
    SchedulingModule,
    ExportsModule,
    ResultsModule,
  ],
})
export class AppModule {}
