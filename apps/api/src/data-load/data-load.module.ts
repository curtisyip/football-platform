import { Module } from "@nestjs/common";
import { AgeGroupsModule } from "../age-groups/age-groups.module.js";
import { DrawModule } from "../draw/draw.module.js";
import { ResultsModule } from "../results/results.module.js";
import { SchedulingModule } from "../scheduling/scheduling.module.js";
import { TeamsModule } from "../teams/teams.module.js";
import { TournamentsModule } from "../tournaments/tournaments.module.js";
import { DataLoadService } from "./data-load.service.js";

/** The one-off data load (C7): used by its script and tests, never imported by AppModule. */
@Module({
  imports: [
    TournamentsModule,
    AgeGroupsModule,
    TeamsModule,
    DrawModule,
    ResultsModule,
    SchedulingModule,
  ],
  providers: [DataLoadService],
  exports: [DataLoadService],
})
export class DataLoadModule {}
