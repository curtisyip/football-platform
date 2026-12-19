import {
  applyDecorators,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  type PipeTransform,
  Req,
  UseFilters,
} from "@nestjs/common";
import type { Request } from "express";
import { Public } from "../auth/public.decorator.js";
import { PublicPageExceptionFilter } from "./public-page-exception.filter.js";
import {
  PUBLIC_PAGE_CACHE_CONTROL,
  PUBLIC_PAGE_CDN_CACHE_CONTROL,
} from "./public-site.constants.js";
import { PublicSiteService } from "./public-site.service.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A malformed id in a public URL is simply a page that does not exist. */
class PublicIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!UUID.test(value)) throw new NotFoundException("Page not found.");
    return value.toLowerCase();
  }
}
const id = new PublicIdPipe();

/** HTML with the public cache policy (J7, J8; decision 0003). */
const PublicPage = () =>
  applyDecorators(
    Header("Content-Type", "text/html; charset=utf-8"),
    Header("Cache-Control", PUBLIC_PAGE_CACHE_CONTROL),
    Header("CDN-Cache-Control", PUBLIC_PAGE_CDN_CACHE_CONTROL),
  );

/** Public HTML pages, served outside the /api prefix (see configureApp). No login. */
@Public()
@Controller()
@UseFilters(PublicPageExceptionFilter)
export class PublicSiteController {
  constructor(private readonly publicSite: PublicSiteService) {}

  @Get("spike/team")
  @Header("Content-Type", "text/html; charset=utf-8")
  @Header("Cache-Control", PUBLIC_PAGE_CACHE_CONTROL)
  @Header("CDN-Cache-Control", PUBLIC_PAGE_CDN_CACHE_CONTROL)
  spikeTeamPage(@Req() req: Request): Promise<string> {
    return this.publicSite.renderSpikeTeamPage(req.path);
  }

  @Get("t/:tournamentId")
  @PublicPage()
  tournament(@Param("tournamentId", id) t: string, @Req() req: Request): Promise<string> {
    return this.publicSite.tournamentPage(t, req.path);
  }

  @Get("t/:tournamentId/fixtures")
  @PublicPage()
  fixtures(@Param("tournamentId", id) t: string, @Req() req: Request): Promise<string> {
    return this.publicSite.fixturesPage(t, req.path);
  }

  @Get("t/:tournamentId/a/:ageGroupId")
  @PublicPage()
  ageGroup(
    @Param("tournamentId", id) t: string,
    @Param("ageGroupId", id) a: string,
    @Req() req: Request,
  ): Promise<string> {
    return this.publicSite.ageGroupPage(t, a, req.path);
  }

  @Get("t/:tournamentId/a/:ageGroupId/pool/:poolId")
  @PublicPage()
  pool(
    @Param("tournamentId", id) t: string,
    @Param("ageGroupId", id) a: string,
    @Param("poolId", id) p: string,
    @Req() req: Request,
  ): Promise<string> {
    return this.publicSite.poolPage(t, a, p, req.path);
  }

  @Get("t/:tournamentId/a/:ageGroupId/cup")
  @PublicPage()
  cup(
    @Param("tournamentId", id) t: string,
    @Param("ageGroupId", id) a: string,
    @Req() req: Request,
  ): Promise<string> {
    return this.publicSite.bracketPage(t, a, "CUP", req.path);
  }

  @Get("t/:tournamentId/a/:ageGroupId/plate")
  @PublicPage()
  plate(
    @Param("tournamentId", id) t: string,
    @Param("ageGroupId", id) a: string,
    @Req() req: Request,
  ): Promise<string> {
    return this.publicSite.bracketPage(t, a, "PLATE", req.path);
  }

  @Get("t/:tournamentId/team/:teamId")
  @PublicPage()
  team(
    @Param("tournamentId", id) t: string,
    @Param("teamId", id) teamId: string,
    @Req() req: Request,
  ): Promise<string> {
    return this.publicSite.teamPage(t, teamId, req.path);
  }
}
