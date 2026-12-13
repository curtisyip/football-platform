import { existsSync } from "node:fs";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module.js";
import { configureApp } from "./configure-app.js";

// Local development reads apps/api/.env; hosted environments set variables directly.
if (existsSync(".env")) process.loadEnvFile(".env");

const app = await NestFactory.create<NestExpressApplication>(AppModule);
configureApp(app);
await app.listen(Number(process.env.PORT ?? 3000));
