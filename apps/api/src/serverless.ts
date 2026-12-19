import "reflect-metadata";
import type { IncomingMessage, ServerResponse } from "node:http";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module.js";
import { configureApp } from "./configure-app.js";

// Entry point for a serverless host (Vercel; decision 0002), used in place of main.ts.
// The app starts once per instance and serves every request that instance receives.
// The host sets variables directly; no .env is read.

type Handler = (req: IncomingMessage, res: ServerResponse) => void;
let ready: Promise<Handler> | undefined;

async function start(): Promise<Handler> {
  // Throw instead of exiting the process, so a failed start is retried (below).
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { abortOnError: false });
  // The host's CDN serves the organiser app (vercel.json), so WEB_APP_DIR is ignored here.
  configureApp(app, null);
  await app.init();
  return app.getHttpAdapter().getInstance() as Handler;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  // A failed start is retried on the next request rather than cached.
  ready ??= start().catch((error: unknown) => {
    ready = undefined;
    throw error;
  });
  (await ready)(req, res);
}
