import {
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { AUTH_CONFIG, type AuthConfig } from "./auth.constants.js";
import { IS_PUBLIC } from "./public.decorator.js";
import type { RequestWithUser } from "./request-user.js";
import { readSessionToken } from "./session-cookie.js";
import { SessionsService } from "./sessions.service.js";

/**
 * Deny by default: every route needs a signed-in user unless marked @Public()
 * (decision 0004 §3). Public routes never touch the session table.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<RequestWithUser>();
    const token = readSessionToken(req, this.config);
    const user = token ? await this.sessions.resolve(token) : null;
    if (!user) throw new UnauthorizedException("Sign in to continue.");
    req.user = user;
    return true;
  }
}
