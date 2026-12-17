import { Body, Controller, Get, HttpCode, Param, Post } from "@nestjs/common";
import {
  swapInputSchema,
  type AgeGroupChangeResult,
  type CurrentUser,
  type LockPreview,
  type SwapInput,
  type SwapPreview,
} from "@football/schemas";
import { SignedInUser } from "../auth/request-user.js";
import { IdParamPipe } from "../common/id-param.pipe.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { DrawService } from "./draw.service.js";

const id = new IdParamPipe();
const swap = new ZodValidationPipe(swapInputSchema);

/** Draw lock, unlock and swaps after lock for one age group (D4, D5, E1). */
@Controller("tournaments/:tournamentId/age-groups/:ageGroupId/draw")
export class DrawController {
  constructor(private readonly draw: DrawService) {}

  @Get("lock-preview")
  lockPreview(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("ageGroupId", id) ageGroupId: string,
  ): Promise<LockPreview> {
    return this.draw.lockPreview(user, tournamentId, ageGroupId);
  }

  @Post("lock")
  @HttpCode(200)
  lock(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("ageGroupId", id) ageGroupId: string,
  ): Promise<AgeGroupChangeResult> {
    return this.draw.lock(user, tournamentId, ageGroupId);
  }

  @Post("unlock")
  @HttpCode(200)
  unlock(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("ageGroupId", id) ageGroupId: string,
  ): Promise<AgeGroupChangeResult> {
    return this.draw.unlock(user, tournamentId, ageGroupId);
  }

  /** A preview only: changes nothing. POST because it takes a body. */
  @Post("swap-preview")
  @HttpCode(200)
  swapPreview(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("ageGroupId", id) ageGroupId: string,
    @Body(swap) input: SwapInput,
  ): Promise<SwapPreview> {
    return this.draw.swapPreview(user, tournamentId, ageGroupId, input);
  }

  @Post("swap")
  @HttpCode(200)
  swap(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("ageGroupId", id) ageGroupId: string,
    @Body(swap) input: SwapInput,
  ): Promise<AgeGroupChangeResult> {
    return this.draw.swap(user, tournamentId, ageGroupId, input);
  }
}
