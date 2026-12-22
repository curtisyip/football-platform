import { Module } from "@nestjs/common";
import { AgeGroupsModule } from "../age-groups/age-groups.module.js";
import { MatchDaysController } from "./match-days.controller.js";
import { MatchDaysService } from "./match-days.service.js";

/** When matches are played: match days for now (decision 0012 §7); times with Phase 9. */
@Module({
  imports: [AgeGroupsModule],
  controllers: [MatchDaysController],
  providers: [MatchDaysService],
  exports: [MatchDaysService],
})
export class SchedulingModule {}
