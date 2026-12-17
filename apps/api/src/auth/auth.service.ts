import { HttpException, HttpStatus, Injectable, UnauthorizedException } from "@nestjs/common";
import type { CurrentUser } from "@football/schemas";
import { getDummyHash, hashPassword, verifyPassword } from "../accounts/password.js";
import { PrismaService } from "../database/prisma.service.js";
import { SIGN_IN_LOCK_MS, SIGN_IN_MAX_FAILURES, SIGN_IN_WINDOW_MS } from "./auth.constants.js";
import { SessionsService } from "./sessions.service.js";

export const SIGN_IN_FAILED_MESSAGE = "Email or password is incorrect.";
export const SIGN_IN_LOCKED_MESSAGE = "Too many sign-in attempts. Try again in 15 minutes.";

/** Email and password sign-in with per-account throttling (A1; decision 0004 §2). */
@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
  ) {}

  /** `email` must already be normalised (signInRequestSchema lower-cases it). */
  async signIn(email: string, password: string): Promise<{ user: CurrentUser; token: string }> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) {
      await verifyPassword(password, await getDummyHash());
      throw new UnauthorizedException(SIGN_IN_FAILED_MESSAGE);
    }

    const now = Date.now();
    if (user.lockedUntil && user.lockedUntil.getTime() > now) {
      throw new HttpException(SIGN_IN_LOCKED_MESSAGE, HttpStatus.TOO_MANY_REQUESTS);
    }

    const { ok, needsRehash } = await verifyPassword(password, user.passwordHash);
    if (!ok) {
      await this.recordFailure(user.id, user.failedSignInCount, user.failedSignInWindowFrom, now);
      throw new UnauthorizedException(SIGN_IN_FAILED_MESSAGE);
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failedSignInCount: 0,
        failedSignInWindowFrom: null,
        lockedUntil: null,
        ...(needsRehash ? { passwordHash: await hashPassword(password) } : {}),
      },
    });
    const token = await this.sessions.create(user.id);
    return { user: { id: user.id, email: user.email, name: user.name, role: user.role }, token };
  }

  private async recordFailure(
    userId: string,
    count: number,
    windowFrom: Date | null,
    now: number,
  ): Promise<void> {
    const windowOpen = windowFrom !== null && now - windowFrom.getTime() < SIGN_IN_WINDOW_MS;
    const failures = windowOpen ? count + 1 : 1;
    const lock = failures >= SIGN_IN_MAX_FAILURES;
    await this.prisma.user.update({
      where: { id: userId },
      data: lock
        ? {
            failedSignInCount: 0,
            failedSignInWindowFrom: null,
            lockedUntil: new Date(now + SIGN_IN_LOCK_MS),
          }
        : {
            failedSignInCount: failures,
            failedSignInWindowFrom: windowOpen ? windowFrom : new Date(now),
          },
    });
  }
}
