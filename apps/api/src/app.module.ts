import { Module } from "@nestjs/common";
import { AccountsModule } from "./accounts/accounts.module.js";
import { AuditModule } from "./audit/audit.module.js";
import { AuthModule } from "./auth/auth.module.js";
import { DatabaseModule } from "./database/database.module.js";
import { HealthModule } from "./health/health.module.js";
import { PublicSiteModule } from "./public-site/public-site.module.js";

@Module({
  imports: [
    DatabaseModule,
    AuditModule,
    AccountsModule,
    AuthModule,
    HealthModule,
    PublicSiteModule,
  ],
})
export class AppModule {}
