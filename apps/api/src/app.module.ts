import { Module } from "@nestjs/common";
import { DatabaseModule } from "./database/database.module.js";
import { HealthModule } from "./health/health.module.js";
import { PublicSiteModule } from "./public-site/public-site.module.js";

@Module({
  imports: [DatabaseModule, HealthModule, PublicSiteModule],
})
export class AppModule {}
