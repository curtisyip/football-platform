import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// Load apps/api/.env when present. CI sets DATABASE_URL directly instead.
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Optional so `prisma generate` works without a database; migrate commands need it.
    url: process.env.DATABASE_URL ?? "",
  },
});
