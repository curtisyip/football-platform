import { Module } from "@nestjs/common";
import { AgeGroupsModule } from "../age-groups/age-groups.module.js";
import { MatchDaysController } from "./match-days.controller.js";
import { MatchDaysService } from "./match-days.service.js";
import { ScheduleController } from "./schedule.controller.js";
import { ScheduleService } from "./schedule.service.js";

/** When and where matches are played: match days (decision 0012 §7) and placements (decision 0014). */
@Module({
  imports: [AgeGroupsModule],
  controllers: [MatchDaysController, ScheduleController],
  providers: [MatchDaysService, ScheduleService],
  exports: [MatchDaysService],
})
export class SchedulingModule {}
