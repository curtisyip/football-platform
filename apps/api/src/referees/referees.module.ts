import { Module } from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module.js";
import { MyMatchesController, RefereesController } from "./referees.controller.js";
import { RefereesService } from "./referees.service.js";

@Module({
  imports: [AccountsModule],
  controllers: [RefereesController, MyMatchesController],
  providers: [RefereesService],
})
export class RefereesModule {}
