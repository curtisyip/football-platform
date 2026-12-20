import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import {
  ageGroupCreateSchema,
  ageGroupInputSchema,
  type AgeGroupCreate,
  type AgeGroupDetail,
  type AgeGroupDetails,
  type CurrentUser,
  type TournamentDetail,
} from "@football/schemas";
import { SignedInUser } from "../auth/request-user.js";
import { IdParamPipe } from "../common/id-param.pipe.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AgeGroupsService } from "./age-groups.service.js";

const body = new ZodValidationPipe(ageGroupInputSchema);
const createBody = new ZodValidationPipe(ageGroupCreateSchema);
const id = new IdParamPipe();

/** Age groups within a tournament (B2, B4). Every change returns the updated tournament. */
@Controller("tournaments/:tournamentId/age-groups")
export class AgeGroupsController {
  constructor(private readonly ageGroups: AgeGroupsService) {}

  @Get(":ageGroupId")
  get(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("ageGroupId", id) ageGroupId: string,
  ): Promise<AgeGroupDetail> {
    return this.ageGroups.getDetail(user, tournamentId, ageGroupId);
  }

  @Post()
  add(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Body(createBody) input: AgeGroupCreate,
  ): Promise<TournamentDetail> {
    return this.ageGroups.add(user, tournamentId, input);
  }

  @Patch(":ageGroupId")
  update(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("ageGroupId", id) ageGroupId: string,
    @Body(body) input: AgeGroupDetails,
  ): Promise<TournamentDetail> {
    return this.ageGroups.update(user, tournamentId, ageGroupId, input);
  }

  @Delete(":ageGroupId")
  delete(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("ageGroupId", id) ageGroupId: string,
  ): Promise<TournamentDetail> {
    return this.ageGroups.delete(user, tournamentId, ageGroupId);
  }
}
