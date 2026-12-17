import type { CookieOptions, Request, Response } from "express";
import { SESSION_ABSOLUTE_MS, type AuthConfig } from "./auth.constants.js";
import { parseCookies } from "./cookies.js";

function cookieOptions(config: AuthConfig): CookieOptions {
  return { httpOnly: true, sameSite: "lax", secure: config.secureCookies, path: "/" };
}

export function setSessionCookie(res: Response, token: string, config: AuthConfig): void {
  res.cookie(config.cookieName, token, { ...cookieOptions(config), maxAge: SESSION_ABSOLUTE_MS });
}

export function clearSessionCookie(res: Response, config: AuthConfig): void {
  res.clearCookie(config.cookieName, cookieOptions(config));
}

export function readSessionToken(req: Request, config: AuthConfig): string | undefined {
  return parseCookies(req.headers.cookie).get(config.cookieName);
}
