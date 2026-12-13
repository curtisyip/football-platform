import { Injectable } from "@nestjs/common";
import type { HealthResponse } from "@football/schemas";
import { PrismaService } from "../database/prisma.service.js";

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  async check(): Promise<HealthResponse> {
    const database = await this.prisma.$queryRaw`SELECT 1`.then(
      () => "ok" as const,
      () => "fail" as const,
    );
    return { status: database === "ok" ? "ok" : "degraded", checks: { database } };
  }
}
