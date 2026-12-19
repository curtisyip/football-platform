import { Module } from "@nestjs/common";
import { ResultsController } from "./results.controller.js";
import { ResultsService } from "./results.service.js";
import { StandingsService } from "./standings.service.js";

@Module({
  controllers: [ResultsController],
  providers: [ResultsService, StandingsService],
  exports: [ResultsService, StandingsService],
})
export class ResultsModule {}
