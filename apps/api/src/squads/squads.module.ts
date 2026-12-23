import { Module } from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module.js";
import { MyTeamsController, SquadsController } from "./squads.controller.js";
import { SquadsService } from "./squads.service.js";

@Module({
  imports: [AccountsModule],
  controllers: [SquadsController, MyTeamsController],
  providers: [SquadsService],
})
export class SquadsModule {}
