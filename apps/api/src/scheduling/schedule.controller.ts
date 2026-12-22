import { Body, Controller, Get, HttpCode, Param, Post, Put } from "@nestjs/common";
import {
  bulkApplySchema,
  bulkInputSchema,
  type BulkApply,
  type BulkInput,
  type BulkPreview,
  matchPlacementInputSchema,
  matchStateInputSchema,
  type MatchStateInput,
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

  /** What a bulk shift or pitch move would do, without doing it (I6, I7; decision 0015). */
  @Post("schedule/bulk/preview")
  @HttpCode(200)
  bulkPreview(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", IdParamPipe) tournamentId: string,
    @Body(new ZodValidationPipe(bulkInputSchema)) input: BulkInput,
  ): Promise<BulkPreview> {
    return this.schedule.bulkPreview(user, tournamentId, input);
  }

  /** Apply a previewed bulk change: one logged change, one notice (I8; decision 0015). */
  @Post("schedule/bulk")
  @HttpCode(200)
  bulkApply(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", IdParamPipe) tournamentId: string,
    @Body(new ZodValidationPipe(bulkApplySchema)) input: BulkApply,
  ): Promise<PlacementResult> {
    return this.schedule.bulkApply(user, tournamentId, input);
  }

  /** Postpone a match: off the schedule, no new time yet (I1; decision 0015). */
  @Post("fixtures/:fixtureId/postpone")
  @HttpCode(200)
  postpone(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", IdParamPipe) tournamentId: string,
    @Param("fixtureId", IdParamPipe) fixtureId: string,
    @Body(new ZodValidationPipe(matchStateInputSchema)) input: MatchStateInput,
  ): Promise<PlacementResult> {
    return this.schedule.changeState(user, tournamentId, fixtureId, "POSTPONE", input.notice);
  }

  /** Cancel a match; a forfeit or walkover at the desk decides it (I1, I5; decision 0015). */
  @Post("fixtures/:fixtureId/cancel")
  @HttpCode(200)
  cancel(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", IdParamPipe) tournamentId: string,
    @Param("fixtureId", IdParamPipe) fixtureId: string,
    @Body(new ZodValidationPipe(matchStateInputSchema)) input: MatchStateInput,
  ): Promise<PlacementResult> {
    return this.schedule.changeState(user, tournamentId, fixtureId, "CANCEL", input.notice);
  }

  /** A postponed or cancelled match is scheduled again, without a time (decision 0015). */
  @Post("fixtures/:fixtureId/reinstate")
  @HttpCode(200)
  reinstate(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", IdParamPipe) tournamentId: string,
    @Param("fixtureId", IdParamPipe) fixtureId: string,
    @Body(new ZodValidationPipe(matchStateInputSchema)) input: MatchStateInput,
  ): Promise<PlacementResult> {
    return this.schedule.changeState(user, tournamentId, fixtureId, "REINSTATE", input.notice);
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
