import type { z } from "zod";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * GET a JSON endpoint on the same origin and validate it with a shared schema.
 * Paths are relative (/api/...), so no CORS and no tokens in JavaScript (CLAUDE.md, Auth).
 * `acceptStatuses` lists non-2xx statuses whose body is still a valid response (e.g. 503 health).
 */
export async function getJson<T>(
  path: string,
  schema: z.ZodType<T>,
  acceptStatuses: readonly number[] = [],
): Promise<T> {
  const res = await fetch(path, {
    headers: { Accept: "application/json" },
    credentials: "same-origin",
  });
  if (!res.ok && !acceptStatuses.includes(res.status)) {
    throw new ApiError(`GET ${path} failed with ${res.status}`, res.status);
  }
  return schema.parse(await res.json());
}
