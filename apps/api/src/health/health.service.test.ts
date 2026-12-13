import { describe, expect, it } from "vitest";
import type { PrismaService } from "../database/prisma.service.js";
import { HealthService } from "./health.service.js";

function serviceWith(queryRaw: () => Promise<unknown>): HealthService {
  return new HealthService({ $queryRaw: queryRaw } as unknown as PrismaService);
}

describe("HealthService", () => {
  it("is ok when the database answers", async () => {
    await expect(serviceWith(async () => [{ "?column?": 1 }]).check()).resolves.toEqual({
      status: "ok",
      checks: { database: "ok" },
    });
  });

  it("is degraded when the database query fails", async () => {
    const failing = async () => {
      throw new Error("connection refused");
    };
    await expect(serviceWith(failing).check()).resolves.toEqual({
      status: "degraded",
      checks: { database: "fail" },
    });
  });
});
