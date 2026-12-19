import { existsSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import type { NestExpressApplication } from "@nestjs/platform-express";
import type { NextFunction, Request, Response } from "express";

/**
 * Paths that never get the app page: the API's own, and build files (a missing one is
 * a 404, not index.html). Everything else is a page of the organiser app.
 */
const NOT_APP_PAGES = /^\/(api|t|static|spike|assets)(\/|$)/;

/**
 * Serves the organiser app's build (apps/web/dist) from the API when WEB_APP_DIR is
 * set, so a host that runs only the API still gives one origin for the app, the API
 * and the public pages: no CORS, cookies stay same-site (CLAUDE.md, Auth; decision 0002).
 * Unset in development, where Vite serves the app and forwards to the API.
 *
 * - /assets/ holds Vite's content-hashed files: cached for a year, immutable.
 * - Any other GET for a page (not an API path) gets index.html, uncached, so the app's
 *   own router handles it and a new deploy is picked up on the next load.
 */
export function serveWebApp(app: NestExpressApplication, dir: string | undefined): void {
  if (!dir) return;
  const root = isAbsolute(dir) ? dir : resolve(process.cwd(), dir);
  const index = join(root, "index.html");
  if (!existsSync(index)) {
    throw new Error(`WEB_APP_DIR is set but ${index} does not exist. Run pnpm build first.`);
  }
  app.useStaticAssets(join(root, "assets"), { prefix: "/assets/", maxAge: "1y", immutable: true });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if ((req.method !== "GET" && req.method !== "HEAD") || NOT_APP_PAGES.test(req.path)) {
      return next();
    }
    if (!req.accepts("html")) return next();
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(index);
  });
}
