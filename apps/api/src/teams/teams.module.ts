import { Module } from "@nestjs/common";
import { AgeGroupsModule } from "../age-groups/age-groups.module.js";
import { ClubsController, TeamsController } from "./teams.controller.js";
import { TeamsService } from "./teams.service.js";

@Module({
  imports: [AgeGroupsModule],
  controllers: [TeamsController, ClubsController],
  providers: [TeamsService],
})
export class TeamsModule {}
