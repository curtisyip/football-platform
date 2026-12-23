import { join } from "node:path";
import { RequestMethod } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { serveWebApp } from "./web-app.js";

/** apps/api/public, from both src/ (tests) and dist/ (built app). */
const PUBLIC_ASSETS_DIR = join(import.meta.dirname, "..", "public");

/**
 * App-wide settings shared by main.ts and the HTTP tests, so tests run against
 * the same configuration as production.
 *
 * The organiser API lives under /api so the web app and API can share one origin
 * (CLAUDE.md, Auth). Public HTML pages and their assets are served outside the prefix.
 */
export function configureApp(
  app: NestExpressApplication,
  /** null: never serve the organiser app (its host serves it). */
  webAppDir: string | null | undefined = process.env.WEB_APP_DIR,
): void {
  app.setGlobalPrefix("api", {
    exclude: [
      { path: "spike/{*rest}", method: RequestMethod.GET },
      // The public site (J1; decision 0009).
      { path: "t/{*rest}", method: RequestMethod.GET },
      // The public site's stylesheet, named by its hash (decision 0019).
      { path: "static/css/{*rest}", method: RequestMethod.GET },
      { path: "static/js/{*rest}", method: RequestMethod.GET },
    ],
  });
  // Not /assets/: that is where the organiser app's build puts its files, and both are
  // served from one origin.
  app.useStaticAssets(PUBLIC_ASSETS_DIR, { prefix: "/static/", maxAge: "1d" });
  serveWebApp(app, webAppDir ?? undefined);
  app.enableShutdownHooks();
}
