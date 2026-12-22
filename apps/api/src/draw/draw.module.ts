import { Module } from "@nestjs/common";
import { AgeGroupsModule } from "../age-groups/age-groups.module.js";
import { DrawController } from "./draw.controller.js";
import { DrawService } from "./draw.service.js";
import { StructureController } from "./structure.controller.js";
import { StructureService } from "./structure.service.js";

@Module({
  imports: [AgeGroupsModule],
  controllers: [DrawController, StructureController],
  providers: [DrawService, StructureService],
  exports: [DrawService, StructureService],
})
export class DrawModule {}
