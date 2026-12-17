import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from "@nestjs/common";
import { signInRequestSchema, type CurrentUser, type SignInRequest } from "@football/schemas";
import type { Request, Response } from "express";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AUTH_CONFIG, type AuthConfig } from "./auth.constants.js";
import { AuthService } from "./auth.service.js";
import { Public } from "./public.decorator.js";
import { SignedInUser } from "./request-user.js";
import { clearSessionCookie, readSessionToken, setSessionCookie } from "./session-cookie.js";
import { SessionsService } from "./sessions.service.js";

@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
  ) {}

  @Public()
  @Post("sign-in")
  @HttpCode(200)
  async signIn(
    @Body(new ZodValidationPipe(signInRequestSchema)) body: SignInRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CurrentUser> {
    const { user, token } = await this.auth.signIn(body.email, body.password);
    setSessionCookie(res, token, this.config);
    return user;
  }

  /** Public so a stale or expired cookie can still be cleared. */
  @Public()
  @Post("sign-out")
  @HttpCode(204)
  async signOut(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    const token = readSessionToken(req, this.config);
    if (token) await this.sessions.revoke(token);
    clearSessionCookie(res, this.config);
  }

  @Get("me")
  me(@SignedInUser() user: CurrentUser): CurrentUser {
    return user;
  }
}
