import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from "@nestjs/common";
import {
  accountInputSchema,
  passportCheckInputSchema,
  playerInputSchema,
  type AccountInput,
  type CurrentUser,
  type ManagedTeam,
  type NewPasswordResult,
  type PassportCheckInput,
  type PlayerDetails,
  type Squad,
  type SquadOverview,
  type SquadAccountResult,
} from "@football/schemas";
import { SignedInUser } from "../auth/request-user.js";
import { IdParamPipe } from "../common/id-param.pipe.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { SquadsService } from "./squads.service.js";

const id = new IdParamPipe();
const player = new ZodValidationPipe(playerInputSchema);
const passportCheck = new ZodValidationPipe(passportCheckInputSchema);
const account = new ZodValidationPipe(accountInputSchema);

/** A team's squad and managers (A4, P1 to P4; decision 0018). Every change returns the squad. */
@Controller("teams/:teamId")
export class SquadsController {
  constructor(private readonly squads: SquadsService) {}

  @Get()
  get(@SignedInUser() user: CurrentUser, @Param("teamId", id) teamId: string): Promise<Squad> {
    return this.squads.get(user, teamId);
  }

  @Post("players")
  addPlayer(
    @SignedInUser() user: CurrentUser,
    @Param("teamId", id) teamId: string,
    @Body(player) input: PlayerDetails,
  ): Promise<Squad> {
    return this.squads.addPlayer(user, teamId, input);
  }

  @Patch("players/:playerId")
  updatePlayer(
    @SignedInUser() user: CurrentUser,
    @Param("teamId", id) teamId: string,
    @Param("playerId", id) playerId: string,
    @Body(player) input: PlayerDetails,
  ): Promise<Squad> {
    return this.squads.updatePlayer(user, teamId, playerId, input);
  }

  @Delete("players/:playerId")
  removePlayer(
    @SignedInUser() user: CurrentUser,
    @Param("teamId", id) teamId: string,
    @Param("playerId", id) playerId: string,
  ): Promise<Squad> {
    return this.squads.removePlayer(user, teamId, playerId);
  }

  @Put("players/:playerId/passport-check")
  checkPassport(
    @SignedInUser() user: CurrentUser,
    @Param("teamId", id) teamId: string,
    @Param("playerId", id) playerId: string,
    @Body(passportCheck) input: PassportCheckInput,
  ): Promise<Squad> {
    return this.squads.checkPassport(user, teamId, playerId, input.checked);
  }

  @Post("managers")
  addManager(
    @SignedInUser() user: CurrentUser,
    @Param("teamId", id) teamId: string,
    @Body(account) input: AccountInput,
  ): Promise<SquadAccountResult> {
    return this.squads.addManager(user, teamId, input);
  }

  @Delete("managers/:userId")
  removeManager(
    @SignedInUser() user: CurrentUser,
    @Param("teamId", id) teamId: string,
    @Param("userId", id) userId: string,
  ): Promise<Squad> {
    return this.squads.removeManager(user, teamId, userId);
  }

  @Post("managers/:userId/password")
  @HttpCode(200)
  newManagerPassword(
    @SignedInUser() user: CurrentUser,
    @Param("teamId", id) teamId: string,
    @Param("userId", id) userId: string,
  ): Promise<NewPasswordResult> {
    return this.squads.newManagerPassword(user, teamId, userId);
  }
}

/** The organiser's squads overview for a tournament (P2, P3; decision 0018). */
@Controller("tournaments/:tournamentId/squads")
export class SquadOverviewController {
  constructor(private readonly squads: SquadsService) {}

  @Get()
  get(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
  ): Promise<SquadOverview> {
    return this.squads.overview(user, tournamentId);
  }
}

/** A team manager's own teams (decision 0018 §3). */
@Controller("my/teams")
export class MyTeamsController {
  constructor(private readonly squads: SquadsService) {}

  @Get()
  list(@SignedInUser() user: CurrentUser): Promise<ManagedTeam[]> {
    return this.squads.myTeams(user);
  }
}
