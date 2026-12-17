import { Module } from "@nestjs/common";
import { TournamentsModule } from "../tournaments/tournaments.module.js";
import { AgeGroupsController } from "./age-groups.controller.js";
import { AgeGroupsService } from "./age-groups.service.js";

@Module({
  imports: [TournamentsModule],
  controllers: [AgeGroupsController],
  providers: [AgeGroupsService],
  exports: [AgeGroupsService],
})
export class AgeGroupsModule {}
