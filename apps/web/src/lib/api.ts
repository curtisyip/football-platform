import { CSRF_HEADER, CSRF_HEADER_VALUE } from "@football/schemas";
import type { z } from "zod";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** The parsed JSON body, for errors that carry more than a message (e.g. a 409 with the current result). */
    readonly body: unknown = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** The API's message for a failed request, when it sent one (Nest: { message }). */
async function errorFrom(res: Response, fallback: string): Promise<ApiError> {
  let message = fallback;
  let body: unknown = null;
  try {
    body = await res.json();
    if (body && typeof body === "object" && "message" in body && typeof body.message === "string") {
      message = body.message;
    }
  } catch {
    // Not JSON (e.g. a proxy error page): keep the fallback.
  }
  return new ApiError(message, res.status, body);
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
    throw await errorFrom(res, `GET ${path} failed with ${res.status}`);
  }
  return schema.parse(await res.json());
}

/**
 * Send a state-changing request. Adds the CSRF header the API requires (decision 0004 §4),
 * so pages never deal with it. Returns undefined for 204 No Content.
 */
export async function sendJson<T>(
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body: unknown,
  schema: z.ZodType<T>,
): Promise<T>;
export async function sendJson(
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
): Promise<undefined>;
export async function sendJson<T>(
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
  schema?: z.ZodType<T>,
): Promise<T | undefined> {
  const res = await fetch(path, {
    method,
    headers: {
      Accept: "application/json",
      [CSRF_HEADER]: CSRF_HEADER_VALUE,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    credentials: "same-origin",
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!res.ok) throw await errorFrom(res, `${method} ${path} failed with ${res.status}`);
  if (res.status === 204 || !schema) return undefined;
  return schema.parse(await res.json());
}
