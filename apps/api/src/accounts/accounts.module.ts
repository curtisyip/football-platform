import { Module } from "@nestjs/common";
import { AccountsService } from "./accounts.service.js";
import { LinkedAccountsService } from "./linked-accounts.service.js";

@Module({
  providers: [AccountsService, LinkedAccountsService],
  exports: [AccountsService, LinkedAccountsService],
})
export class AccountsModule {}
