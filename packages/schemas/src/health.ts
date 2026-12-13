import { z } from "zod";

/** Response of GET /api/health. Used by the API (step 3) and by smoke tests. */
export const healthResponseSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  checks: z.record(z.string(), z.enum(["ok", "fail"])),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
