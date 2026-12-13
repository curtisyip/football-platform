import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import type { Response } from "express";
import { html } from "./html.js";
import { PUBLIC_ERROR_CACHE_CONTROL } from "./public-site.constants.js";

/**
 * Public pages fail as small, uncached HTML pages rather than JSON. The 5xx status is what
 * tells the CDN to serve its last good copy instead (J8).
 */
@Catch()
export class PublicPageExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(PublicPageExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    if (status >= 500) this.logger.error(exception);

    const message =
      status === HttpStatus.NOT_FOUND
        ? "Page not found."
        : "Results are temporarily unavailable. Please try again in a minute.";

    res
      .status(status)
      .set("Cache-Control", PUBLIC_ERROR_CACHE_CONTROL)
      .set("CDN-Cache-Control", PUBLIC_ERROR_CACHE_CONTROL)
      .type("html")
      .send(
        html`<!doctype html>
<html lang="en-NZ"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Unavailable</title></head>
<body style="font:16px system-ui,sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem"><p>${message}</p></body></html>
`.value,
      );
  }
}
