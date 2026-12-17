import {
  ForbiddenException,
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import { CSRF_HEADER, CSRF_HEADER_VALUE } from "@football/schemas";
import type { Request } from "express";
import { AUTH_CONFIG, type AuthConfig } from "./auth.constants.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Second line of CSRF defence after SameSite=Lax (decision 0004 §4). Every state-changing
 * request, sign-in included, must carry the custom header, and must not come from another
 * site or origin when the browser says where it comes from.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(@Inject(AUTH_CONFIG) private readonly config: AuthConfig) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(req.method)) return true;

    const fetchSite = req.get("Sec-Fetch-Site");
    const origin = req.get("Origin");
    const allowed =
      req.get(CSRF_HEADER) === CSRF_HEADER_VALUE &&
      (fetchSite === undefined || fetchSite === "same-origin") &&
      (origin === undefined || origin === this.config.appOrigin);
    if (!allowed) throw new ForbiddenException("This request was refused.");
    return true;
  }
}
