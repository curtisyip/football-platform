import { existsSync } from "node:fs";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";
import { configureApp } from "./configure-app.js";

// Local development reads apps/api/.env; hosted environments set variables directly.
if (existsSync(".env")) process.loadEnvFile(".env");

const app = await NestFactory.create(AppModule);
configureApp(app);
await app.listen(Number(process.env.PORT ?? 3000));
