import { Body, Controller, Get, HttpCode, Param, Post, Put } from "@nestjs/common";
import {
  goalsInputSchema,
  kickOffInputSchema,
  resultPreviewInputSchema,
  resultSaveInputSchema,
  tieDecisionInputSchema,
  type AgeGroupBracket,
  type AgeGroupStandings,
  type CurrentUser,
  type DeskFixture,
  type DeskView,
  type Goal,
  type KickOffInput,
  type MatchGoals,
  type ResultPreview,
  type ResultPreviewInput,
  type ResultSaveInput,
  type ResultSaveResponse,
  type TieDecisionInput,
} from "@football/schemas";
import { SignedInUser } from "../auth/request-user.js";
import { IdParamPipe } from "../common/id-param.pipe.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { GoalsService } from "./goals.service.js";
import { ResultsService } from "./results.service.js";
import { StandingsService } from "./standings.service.js";

const id = new IdParamPipe();

/** The score desk (G1 to G5), standings (H1, H2) and brackets (E2, E3) for one tournament. */
@Controller("tournaments/:tournamentId")
export class ResultsController {
  constructor(
    private readonly results: ResultsService,
    private readonly standings: StandingsService,
    private readonly goalsService: GoalsService,
  ) {}

  @Get("desk")
  desk(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
  ): Promise<DeskView> {
    return this.results.deskView(user, tournamentId);
  }

  @Put("fixtures/:fixtureId/result")
  save(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("fixtureId", id) fixtureId: string,
    @Body(new ZodValidationPipe(resultSaveInputSchema)) body: ResultSaveInput,
  ): Promise<ResultSaveResponse> {
    return this.results.save(user, tournamentId, fixtureId, body);
  }

  /** A preview only: changes nothing. POST because it takes a body. */
  @Post("fixtures/:fixtureId/result-preview")
  @HttpCode(200)
  preview(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("fixtureId", id) fixtureId: string,
    @Body(new ZodValidationPipe(resultPreviewInputSchema)) body: ResultPreviewInput,
  ): Promise<ResultPreview> {
    return this.results.preview(user, tournamentId, fixtureId, body.change);
  }

  /** A played match's scorers with both squads (J13; decision 0019). */
  @Get("fixtures/:fixtureId/goals")
  goals(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("fixtureId", id) fixtureId: string,
  ): Promise<MatchGoals> {
    return this.goalsService.get(user, tournamentId, fixtureId);
  }

  /** Replaces a played match's scorers; never more than its goals (J13). */
  @Put("fixtures/:fixtureId/goals")
  setGoals(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("fixtureId", id) fixtureId: string,
    @Body(new ZodValidationPipe(goalsInputSchema)) body: { goals: Goal[] },
  ): Promise<MatchGoals> {
    return this.goalsService.set(user, tournamentId, fixtureId, body.goals);
  }

  @Put("fixtures/:fixtureId/kick-off")
  kickOff(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("fixtureId", id) fixtureId: string,
    @Body(new ZodValidationPipe(kickOffInputSchema)) body: KickOffInput,
  ): Promise<DeskFixture> {
    return this.results.kickOff(user, tournamentId, fixtureId, body.started);
  }

  @Get("age-groups/:ageGroupId/standings")
  standingsFor(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("ageGroupId", id) ageGroupId: string,
  ): Promise<AgeGroupStandings> {
    return this.standings.forAgeGroup(user, tournamentId, ageGroupId);
  }

  @Get("age-groups/:ageGroupId/bracket")
  bracketFor(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("ageGroupId", id) ageGroupId: string,
  ): Promise<AgeGroupBracket> {
    return this.standings.bracketFor(user, tournamentId, ageGroupId);
  }

  @Put("age-groups/:ageGroupId/pools/:poolId/tie-decision")
  decideTie(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("ageGroupId", id) ageGroupId: string,
    @Param("poolId", id) poolId: string,
    @Body(new ZodValidationPipe(tieDecisionInputSchema)) body: TieDecisionInput,
  ): Promise<AgeGroupStandings> {
    return this.standings.decideTie(user, tournamentId, ageGroupId, poolId, body.order);
  }
}
