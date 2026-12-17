import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put } from "@nestjs/common";
import {
  placementInputSchema,
  teamInputSchema,
  type AgeGroupChangeResult,
  type ClubListItem,
  type CurrentUser,
  type PlacementInput,
  type TeamDetails,
} from "@football/schemas";
import { SignedInUser } from "../auth/request-user.js";
import { IdParamPipe } from "../common/id-param.pipe.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { TeamsService } from "./teams.service.js";

const body = new ZodValidationPipe(teamInputSchema);
const placement = new ZodValidationPipe(placementInputSchema);
const id = new IdParamPipe();

/** Teams in an age group (C2, C3). Every change returns the age group and any warnings. */
@Controller("tournaments/:tournamentId/age-groups/:ageGroupId/teams")
export class TeamsController {
  constructor(private readonly teams: TeamsService) {}

  @Post()
  add(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("ageGroupId", id) ageGroupId: string,
    @Body(body) input: TeamDetails,
  ): Promise<AgeGroupChangeResult> {
    return this.teams.add(user, tournamentId, ageGroupId, input);
  }

  @Patch(":teamId")
  update(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("ageGroupId", id) ageGroupId: string,
    @Param("teamId", id) teamId: string,
    @Body(body) input: TeamDetails,
  ): Promise<AgeGroupChangeResult> {
    return this.teams.update(user, tournamentId, ageGroupId, teamId, input);
  }

  /** Put the team in a pool, move it, or take it out ({ poolId: null }) (D3, D6). */
  @Put(":teamId/placement")
  place(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("ageGroupId", id) ageGroupId: string,
    @Param("teamId", id) teamId: string,
    @Body(placement) input: PlacementInput,
  ): Promise<AgeGroupChangeResult> {
    return this.teams.place(user, tournamentId, ageGroupId, teamId, input.poolId);
  }

  @Post(":teamId/withdraw")
  @HttpCode(200)
  withdraw(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("ageGroupId", id) ageGroupId: string,
    @Param("teamId", id) teamId: string,
  ): Promise<AgeGroupChangeResult> {
    return this.teams.withdraw(user, tournamentId, ageGroupId, teamId);
  }

  @Post(":teamId/reinstate")
  @HttpCode(200)
  reinstate(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("ageGroupId", id) ageGroupId: string,
    @Param("teamId", id) teamId: string,
  ): Promise<AgeGroupChangeResult> {
    return this.teams.reinstate(user, tournamentId, ageGroupId, teamId);
  }
}

/** The organiser's own clubs (decision 0004 §6), for suggestions when entering a team. */
@Controller("clubs")
export class ClubsController {
  constructor(private readonly teams: TeamsService) {}

  @Get()
  list(@SignedInUser() user: CurrentUser): Promise<ClubListItem[]> {
    return this.teams.listClubs(user);
  }
}
