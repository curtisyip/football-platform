import type { INestApplication } from "@nestjs/common";

/**
 * App-wide settings shared by main.ts and the HTTP tests, so tests run against
 * the same configuration as production.
 *
 * The organiser API lives under /api so the web app and API can share one origin
 * (CLAUDE.md, Auth). Public HTML pages will be served outside this prefix.
 */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix("api");
  app.enableShutdownHooks();
}
