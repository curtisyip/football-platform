import { Injectable } from "@nestjs/common";
import type { CurrentUser } from "@football/schemas";
import { PrismaService } from "../database/prisma.service.js";
import { SESSION_ABSOLUTE_MS, SESSION_IDLE_MS, SESSION_TOUCH_MS } from "./auth.constants.js";
import { generateSessionToken, hashSessionToken } from "./session-token.js";

const USER_FIELDS = { id: true, email: true, name: true, role: true } as const;

/** Sessions stored in Postgres; only the token's hash is kept (decision 0004 §3). */
@Injectable()
export class SessionsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Starts a session and returns the token for the cookie. Clears the user's expired sessions. */
  async create(userId: string): Promise<string> {
    const now = Date.now();
    const token = generateSessionToken();
    await this.prisma.$transaction([
      this.prisma.session.deleteMany({
        where: {
          userId,
          OR: [
            { expiresAt: { lte: new Date(now) } },
            { lastSeenAt: { lte: new Date(now - SESSION_IDLE_MS) } },
          ],
        },
      }),
      this.prisma.session.create({
        data: {
          userId,
          tokenHash: hashSessionToken(token),
          expiresAt: new Date(now + SESSION_ABSOLUTE_MS),
        },
      }),
    ]);
    return token;
  }

  /** The user for a cookie token, or null if the session is unknown, idle too long or expired. */
  async resolve(token: string): Promise<CurrentUser | null> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashSessionToken(token) },
      include: { user: { select: USER_FIELDS } },
    });
    if (!session) return null;

    const now = Date.now();
    const idleFor = now - session.lastSeenAt.getTime();
    if (session.expiresAt.getTime() <= now || idleFor >= SESSION_IDLE_MS) {
      await this.prisma.session.deleteMany({ where: { id: session.id } });
      return null;
    }
    if (idleFor >= SESSION_TOUCH_MS) {
      await this.prisma.session.update({
        where: { id: session.id },
        data: { lastSeenAt: new Date(now) },
      });
    }
    return session.user;
  }

  async revoke(token: string): Promise<void> {
    await this.prisma.session.deleteMany({ where: { tokenHash: hashSessionToken(token) } });
  }
}
