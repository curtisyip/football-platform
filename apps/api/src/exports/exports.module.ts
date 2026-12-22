import { Module } from "@nestjs/common";
import { ResultsModule } from "../results/results.module.js";
import { ExportsController } from "./exports.controller.js";
import { ExportsService } from "./exports.service.js";

@Module({
  imports: [ResultsModule],
  controllers: [ExportsController],
  providers: [ExportsService],
})
export class ExportsModule {}
