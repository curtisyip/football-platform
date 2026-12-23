import {
  applyDecorators,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  type PipeTransform,
  Query,
  Req,
  UseFilters,
} from "@nestjs/common";
import type { Request } from "express";
import { Public } from "../auth/public.decorator.js";
import { SITE_CSS, SITE_CSS_PATH, SITE_JS, SITE_JS_PATH } from "./assets.js";
import { PublicPageExceptionFilter } from "./public-page-exception.filter.js";
import {
  PUBLIC_PAGE_CACHE_CONTROL,
  PUBLIC_PAGE_CDN_CACHE_CONTROL,
  PUBLIC_VERSION_CDN_CACHE_CONTROL,
} from "./public-site.constants.js";
import type { MatchFilters } from "./pages/matches.js";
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

const SLUG = /^[a-z0-9][a-z0-9-]{0,60}$/;

/** A stage's slug in a public URL; anything else is a page that does not exist. */
class PublicSlugPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!SLUG.test(value)) throw new NotFoundException("Page not found.");
    return value;
  }
}
const slug = new PublicSlugPipe();

/** One query value as a string; repeated or missing values are ignored. */
const one = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
const DAY = /^(\d{4}-\d{2}-\d{2}|none)$/;

/** The matches table's filters (J10). Unknown values are dropped rather than refused. */
function matchFilters(q: Record<string, unknown>): MatchFilters {
  const day = one(q["day"]);
  const ageGroup = one(q["ageGroup"]);
  const pitch = one(q["pitch"]);
  return {
    ...(day && DAY.test(day) ? { day } : {}),
    ...(ageGroup && UUID.test(ageGroup) ? { ageGroup: ageGroup.toLowerCase() } : {}),
    ...(pitch && UUID.test(pitch) ? { pitch: pitch.toLowerCase() } : {}),
  };
}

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

  /** The shared stylesheet (decision 0019): its path carries its hash, so it never changes. */
  @Get("static/css/:file")
  @Header("Content-Type", "text/css; charset=utf-8")
  @Header("Cache-Control", "public, max-age=31536000, immutable")
  stylesheet(@Param("file") file: string): string {
    if (`/static/css/${file}` !== SITE_CSS_PATH) throw new NotFoundException("Page not found.");
    return SITE_CSS;
  }

  /** The site script (decision 0019), named by its hash like the stylesheet. */
  @Get("static/js/:file")
  @Header("Content-Type", "text/javascript; charset=utf-8")
  @Header("Cache-Control", "public, max-age=31536000, immutable")
  script(@Param("file") file: string): string {
    if (`/static/js/${file}` !== SITE_JS_PATH) throw new NotFoundException("Page not found.");
    return SITE_JS;
  }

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

  /** The live refresh check (J9; decision 0019): tiny, and cached by the CDN for 15 s. */
  @Get("t/:tournamentId/version")
  @Header("Cache-Control", PUBLIC_PAGE_CACHE_CONTROL)
  @Header("CDN-Cache-Control", PUBLIC_VERSION_CDN_CACHE_CONTROL)
  version(@Param("tournamentId", id) t: string): Promise<{ version: string }> {
    return this.publicSite.version(t);
  }

  @Get("t/:tournamentId/fixtures")
  @PublicPage()
  fixtures(
    @Param("tournamentId", id) t: string,
    @Query() query: Record<string, unknown>,
    @Req() req: Request,
  ): Promise<string> {
    return this.publicSite.fixturesPage(t, req.path, matchFilters(query));
  }

  @Get("t/:tournamentId/m/:matchId")
  @PublicPage()
  match(
    @Param("tournamentId", id) t: string,
    @Param("matchId", id) matchId: string,
    @Req() req: Request,
  ): Promise<string> {
    return this.publicSite.matchPage(t, matchId, req.path);
  }

  @Get("t/:tournamentId/stats")
  @PublicPage()
  stats(@Param("tournamentId", id) t: string, @Req() req: Request): Promise<string> {
    return this.publicSite.statsPage(t, req.path);
  }

  @Get("t/:tournamentId/search")
  @PublicPage()
  search(
    @Param("tournamentId", id) t: string,
    @Query("q") q: unknown,
    @Req() req: Request,
  ): Promise<string> {
    return this.publicSite.searchPage(t, one(q) ?? "", req.path);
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

  /** A stage or section of one ("cup", "plate", "final", "playoff-a"; decision 0012). */
  @Get("t/:tournamentId/a/:ageGroupId/:stage")
  @PublicPage()
  stage(
    @Param("tournamentId", id) t: string,
    @Param("ageGroupId", id) a: string,
    @Param("stage", slug) stage: string,
    @Req() req: Request,
  ): Promise<string> {
    return this.publicSite.bracketPage(t, a, stage, req.path);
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
