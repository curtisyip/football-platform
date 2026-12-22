import { Body, Controller, Delete, HttpCode, Param, Put } from "@nestjs/common";
import {
  competitionStructureSchema,
  type AgeGroupChangeResult,
  type CompetitionStructureInput,
  type CurrentUser,
} from "@football/schemas";
import { SignedInUser } from "../auth/request-user.js";
import { IdParamPipe } from "../common/id-param.pipe.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { StructureService } from "./structure.service.js";

const id = new IdParamPipe();
const body = new ZodValidationPipe(competitionStructureSchema);

/** The organiser's own structure for an age group (B2; decision 0012 §6). */
@Controller("tournaments/:tournamentId/age-groups/:ageGroupId/structure")
export class StructureController {
  constructor(private readonly structures: StructureService) {}

  @Put()
  @HttpCode(200)
  set(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("ageGroupId", id) ageGroupId: string,
    @Body(body) structure: CompetitionStructureInput,
  ): Promise<AgeGroupChangeResult> {
    return this.structures.set(user, tournamentId, ageGroupId, structure);
  }

  @Delete()
  @HttpCode(200)
  clear(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("ageGroupId", id) ageGroupId: string,
  ): Promise<AgeGroupChangeResult> {
    return this.structures.clear(user, tournamentId, ageGroupId);
  }
}
