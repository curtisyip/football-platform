import { Module } from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module.js";
import { DevSeedService } from "./dev-seed.service.js";

/** Development only: used by the seed script and tests, never imported by AppModule. */
@Module({
  imports: [AccountsModule],
  providers: [DevSeedService],
  exports: [DevSeedService],
})
export class DevSeedModule {}
