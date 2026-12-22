import { Body, Controller, Get, HttpCode, Param, Put } from "@nestjs/common";
import {
  matchPlacementInputSchema,
  type CurrentUser,
  type MatchPlacementInput,
  type PlacementResult,
  type ScheduleView,
} from "@football/schemas";
import { SignedInUser } from "../auth/request-user.js";
import { IdParamPipe } from "../common/id-param.pipe.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { ScheduleService } from "./schedule.service.js";

/** The tournament's schedule and match placements (F1 to F4; decision 0014). */
@Controller("tournaments/:tournamentId")
export class ScheduleController {
  constructor(private readonly schedule: ScheduleService) {}

  @Get("schedule")
  view(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", IdParamPipe) tournamentId: string,
  ): Promise<ScheduleView> {
    return this.schedule.view(user, tournamentId);
  }

  @Put("fixtures/:fixtureId/placement")
  @HttpCode(200)
  place(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", IdParamPipe) tournamentId: string,
    @Param("fixtureId", IdParamPipe) fixtureId: string,
    @Body(new ZodValidationPipe(matchPlacementInputSchema)) input: MatchPlacementInput,
  ): Promise<PlacementResult> {
    return this.schedule.place(user, tournamentId, fixtureId, input);
  }
}
