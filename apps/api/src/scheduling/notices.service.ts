import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import type { CurrentUser, Notice, NoticeInput } from "@football/schemas";
import { AuditService } from "../audit/audit.service.js";
import { toZoned } from "../common/zoned-time.js";
import { PrismaService } from "../database/prisma.service.js";
import type { Prisma } from "../generated/prisma/client.js";

type Db = Prisma.TransactionClient;

/**
 * Publishes a notice in the same transaction as the change it is about (I2), audited.
 * `fixtureId` null makes it tournament-wide (I3).
 */
export async function publishNotice(
  tx: Db,
  audit: AuditService,
  user: CurrentUser,
  tournamentId: string,
  fixtureId: string | null,
  text: string,
): Promise<void> {
  const notice = await tx.notice.create({
    data: { tournamentId, fixtureId, text, createdById: user.id },
  });
  await audit.record(tx, {
    actor: { userId: user.id },
    tournamentId,
    action: "notice.create",
    entityType: "notice",
    entityId: notice.id,
    after: { text, fixtureId },
  });
}

/**
 * Notices on the public site (I2, I3; decision 0015): about a match, shown on it and on its
 * teams' pages, or tournament-wide, shown as a banner on every page. Never sent anywhere
 * else (no email, push or SMS: CLAUDE.md). Cleared, never deleted.
 */
@Injectable()
export class NoticesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(user: CurrentUser, tournamentId: string): Promise<Notice[]> {
    return listNotices(this.prisma, user, tournamentId);
  }

  async create(user: CurrentUser, tournamentId: string, input: NoticeInput): Promise<Notice[]> {
    return this.prisma.$transaction(async (tx) => {
      await owned(tx, user, tournamentId);
      const fixtureId = input.fixtureId ?? null;
      if (fixtureId) {
        const fixture = await tx.fixture.findFirst({
          where: { id: fixtureId, ageGroup: { tournamentId } },
          select: { id: true },
        });
        if (!fixture) throw new BadRequestException("That match is not in this tournament.");
      }
      await publishNotice(tx, this.audit, user, tournamentId, fixtureId, input.text);
      return listNotices(tx, user, tournamentId);
    });
  }

  async clear(user: CurrentUser, tournamentId: string, noticeId: string): Promise<Notice[]> {
    return this.prisma.$transaction(async (tx) => {
      await owned(tx, user, tournamentId);
      const notice = await tx.notice.findFirst({ where: { id: noticeId, tournamentId } });
      if (!notice) throw new NotFoundException("Notice not found.");
      if (!notice.clearedAt) {
        await tx.notice.update({ where: { id: noticeId }, data: { clearedAt: new Date() } });
        await this.audit.record(tx, {
          actor: { userId: user.id },
          tournamentId,
          action: "notice.clear",
          entityType: "notice",
          entityId: noticeId,
          before: { text: notice.text, cleared: false },
          after: { cleared: true },
        });
      }
      return listNotices(tx, user, tournamentId);
    });
  }
}

async function owned(db: Db, user: CurrentUser, tournamentId: string) {
  const t = await db.tournament.findFirst({
    where: { id: tournamentId, organiserId: user.id },
    select: { timeZone: true },
  });
  if (!t) throw new NotFoundException("Tournament not found.");
  return t;
}

async function listNotices(db: Db, user: CurrentUser, tournamentId: string): Promise<Notice[]> {
  const t = await owned(db, user, tournamentId);
  const rows = await db.notice.findMany({
    where: { tournamentId },
    orderBy: { createdAt: "desc" },
    include: {
      fixture: { select: { id: true, label: true, ageGroup: { select: { name: true } } } },
    },
  });
  return rows.map((n) => ({
    id: n.id,
    text: n.text,
    fixture: n.fixture
      ? { id: n.fixture.id, label: `${n.fixture.ageGroup.name} ${n.fixture.label}` }
      : null,
    createdAt: n.createdAt.toISOString(),
    createdLocal: toZoned(n.createdAt, t.timeZone),
    cleared: n.clearedAt !== null,
  }));
}
