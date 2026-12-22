import { Controller, Get, Param, ParseEnumPipe, Res } from "@nestjs/common";
import type { CurrentUser } from "@football/schemas";
import type { Response } from "express";
import { SignedInUser } from "../auth/request-user.js";
import { IdParamPipe } from "../common/id-param.pipe.js";
import { ExportsService, type ExportKind } from "./exports.service.js";

/** CSV downloads per age group (K1; decision 0016). */
@Controller("tournaments/:tournamentId/age-groups/:ageGroupId/export")
export class ExportsController {
  constructor(private readonly exports: ExportsService) {}

  @Get(":kind")
  async csv(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", IdParamPipe) tournamentId: string,
    @Param("ageGroupId", IdParamPipe) ageGroupId: string,
    @Param(
      "kind",
      new ParseEnumPipe({ schedule: "schedule", results: "results", standings: "standings" }),
    )
    kind: ExportKind,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    const { filename, body } = await this.exports.csv(user, tournamentId, ageGroupId, kind);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Cache-Control", "no-store");
    return body;
  }
}
