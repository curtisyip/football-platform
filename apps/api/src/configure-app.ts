import { join } from "node:path";
import { RequestMethod } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";

/** apps/api/public, from both src/ (tests) and dist/ (built app). */
const PUBLIC_ASSETS_DIR = join(import.meta.dirname, "..", "public");

/**
 * App-wide settings shared by main.ts and the HTTP tests, so tests run against
 * the same configuration as production.
 *
 * The organiser API lives under /api so the web app and API can share one origin
 * (CLAUDE.md, Auth). Public HTML pages and their assets are served outside the prefix.
 */
export function configureApp(app: NestExpressApplication): void {
  app.setGlobalPrefix("api", {
    exclude: [{ path: "spike/{*rest}", method: RequestMethod.GET }],
  });
  app.useStaticAssets(PUBLIC_ASSETS_DIR, { prefix: "/assets/", maxAge: "1d" });
  app.enableShutdownHooks();
}
