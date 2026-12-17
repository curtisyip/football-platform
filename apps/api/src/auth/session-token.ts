import { createHash, randomBytes } from "node:crypto";

/** A random 32-byte session token for the cookie (decision 0004 §3). */
export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

/** What the database stores instead of the token, so a leaked backup cannot sign anyone in. */
export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
