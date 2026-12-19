import { Module } from "@nestjs/common";
import { AgeGroupsModule } from "../age-groups/age-groups.module.js";
import { DrawController } from "./draw.controller.js";
import { DrawService } from "./draw.service.js";

@Module({
  imports: [AgeGroupsModule],
  controllers: [DrawController],
  providers: [DrawService],
  exports: [DrawService],
})
export class DrawModule {}
