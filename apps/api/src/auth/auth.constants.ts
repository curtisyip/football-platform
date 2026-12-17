/** Settings for sessions and CSRF checks (decision 0004 §3 and §4). */
export const AUTH_CONFIG = Symbol("AUTH_CONFIG");

export interface AuthConfig {
  /** The organiser app's origin; requests that change state must come from it. */
  appOrigin: string;
  /** Over HTTPS: Secure cookies with the __Host- prefix. */
  secureCookies: boolean;
  cookieName: string;
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export const SESSION_IDLE_MS = 7 * DAY;
export const SESSION_ABSOLUTE_MS = 30 * DAY;
/** Last use is written at most this often, so reads do not each cause a write. */
export const SESSION_TOUCH_MS = 5 * MINUTE;

export const SIGN_IN_MAX_FAILURES = 10;
export const SIGN_IN_WINDOW_MS = 15 * MINUTE;
export const SIGN_IN_LOCK_MS = 15 * MINUTE;

export function authConfigFromEnv(env: NodeJS.ProcessEnv): AuthConfig {
  const configured = env.APP_ORIGIN;
  if (!configured && env.NODE_ENV === "production") {
    throw new Error("APP_ORIGIN must be set in production (the organiser app's origin).");
  }
  const appOrigin = new URL(configured ?? "http://localhost:5173").origin;
  const secureCookies = appOrigin.startsWith("https:");
  return { appOrigin, secureCookies, cookieName: secureCookies ? "__Host-sid" : "sid" };
}
