import { Body, Controller, HttpCode, Param, Put } from "@nestjs/common";
import {
  matchDayInputSchema,
  type AgeGroupChangeResult,
  type CurrentUser,
  type MatchDayInput,
} from "@football/schemas";
import { SignedInUser } from "../auth/request-user.js";
import { IdParamPipe } from "../common/id-param.pipe.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { MatchDaysService } from "./match-days.service.js";

/** Match days for an age group's matches (decision 0012 §7). */
@Controller("tournaments/:tournamentId/age-groups/:ageGroupId/match-days")
export class MatchDaysController {
  constructor(private readonly matchDays: MatchDaysService) {}

  @Put()
  @HttpCode(200)
  set(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", IdParamPipe) tournamentId: string,
    @Param("ageGroupId", IdParamPipe) ageGroupId: string,
    @Body(new ZodValidationPipe(matchDayInputSchema)) input: MatchDayInput,
  ): Promise<AgeGroupChangeResult> {
    return this.matchDays.set(user, tournamentId, ageGroupId, input);
  }
}
