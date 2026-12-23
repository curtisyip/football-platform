import { Module } from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module.js";
import {
  MyTeamsController,
  SquadOverviewController,
  SquadsController,
} from "./squads.controller.js";
import { SquadsService } from "./squads.service.js";

@Module({
  imports: [AccountsModule],
  controllers: [SquadsController, SquadOverviewController, MyTeamsController],
  providers: [SquadsService],
})
export class SquadsModule {}
