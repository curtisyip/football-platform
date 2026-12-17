import { Controller, Get, Header, Req, UseFilters } from "@nestjs/common";
import type { Request } from "express";
import { Public } from "../auth/public.decorator.js";
import { PublicPageExceptionFilter } from "./public-page-exception.filter.js";
import {
  PUBLIC_PAGE_CACHE_CONTROL,
  PUBLIC_PAGE_CDN_CACHE_CONTROL,
} from "./public-site.constants.js";
import { PublicSiteService } from "./public-site.service.js";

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
}
