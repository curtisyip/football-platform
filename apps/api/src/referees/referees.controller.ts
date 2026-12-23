import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from "@nestjs/common";
import {
  accountInputSchema,
  appointInputSchema,
  matchSheetQuerySchema,
  type AccountInput,
  type AppointInput,
  type CurrentUser,
  type MatchSheet,
  type MatchSheetQuery,
  type MyMatch,
  type NewPasswordResult,
  type RefereeAccountResult,
  type RefereeBoard,
} from "@football/schemas";
import { SignedInUser } from "../auth/request-user.js";
import { IdParamPipe } from "../common/id-param.pipe.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { RefereesService } from "./referees.service.js";

const id = new IdParamPipe();
const account = new ZodValidationPipe(accountInputSchema);
const appoint = new ZodValidationPipe(appointInputSchema);
const sheetQuery = new ZodValidationPipe(matchSheetQuerySchema);

/** A tournament's referees and appointments (R1, R2; decision 0018 §6). Organiser only. */
@Controller("tournaments/:tournamentId")
export class RefereesController {
  constructor(private readonly referees: RefereesService) {}

  /** Printable match sheets (R4, K1): all, one age group's or one referee's. */
  @Get("match-sheets")
  sheets(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Query(sheetQuery) query: MatchSheetQuery,
  ): Promise<MatchSheet[]> {
    return this.referees.sheets(user, tournamentId, query);
  }

  @Get("referees")
  board(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
  ): Promise<RefereeBoard> {
    return this.referees.board(user, tournamentId);
  }

  @Post("referees")
  add(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Body(account) input: AccountInput,
  ): Promise<RefereeAccountResult> {
    return this.referees.add(user, tournamentId, input);
  }

  @Delete("referees/:userId")
  remove(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("userId", id) userId: string,
  ): Promise<RefereeBoard> {
    return this.referees.remove(user, tournamentId, userId);
  }

  @Post("referees/:userId/password")
  @HttpCode(200)
  newPassword(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("userId", id) userId: string,
  ): Promise<NewPasswordResult> {
    return this.referees.newPassword(user, tournamentId, userId);
  }

  @Put("fixtures/:fixtureId/referee")
  appoint(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("fixtureId", id) fixtureId: string,
    @Body(appoint) input: AppointInput,
  ): Promise<RefereeBoard> {
    return this.referees.appoint(user, tournamentId, fixtureId, input.refereeId);
  }
}

/** A referee's own appointed matches (R3). */
@Controller("my/matches")
export class MyMatchesController {
  constructor(private readonly referees: RefereesService) {}

  @Get()
  list(@SignedInUser() user: CurrentUser): Promise<MyMatch[]> {
    return this.referees.myMatches(user);
  }
}

/** A referee's printable sheets for their own matches (R4). */
@Controller("my/match-sheets")
export class MySheetsController {
  constructor(private readonly referees: RefereesService) {}

  @Get()
  list(@SignedInUser() user: CurrentUser): Promise<MatchSheet[]> {
    return this.referees.mySheets(user);
  }
}
