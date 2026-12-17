import { Controller, Get, HttpStatus, Res } from "@nestjs/common";
import type { HealthResponse } from "@football/schemas";
import type { Response } from "express";
import { Public } from "../auth/public.decorator.js";
import { HealthService } from "./health.service.js";

@Public()
@Controller("health")
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  /** 200 when every check passes, 503 when degraded, so a host can alert on it. */
  @Get()
  async check(@Res({ passthrough: true }) res: Response): Promise<HealthResponse> {
    const result = await this.healthService.check();
    if (result.status !== "ok") res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return result;
  }
}
