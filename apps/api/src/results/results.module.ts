import { Module } from "@nestjs/common";
import { GoalsService } from "./goals.service.js";
import { ResultsController } from "./results.controller.js";
import { ResultsService } from "./results.service.js";
import { StandingsService } from "./standings.service.js";

@Module({
  controllers: [ResultsController],
  providers: [ResultsService, StandingsService, GoalsService],
  exports: [ResultsService, StandingsService],
})
export class ResultsModule {}
