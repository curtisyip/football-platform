import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { refereeClashes } from "@football/engine";
import type {
  AccountInput,
  CurrentUser,
  DeskFixture,
  MatchSheet,
  MatchSheetQuery,
  MyMatch,
  NewPasswordResult,
  RefereeAccountResult,
  RefereeBoard,
  RefereeMatch,
} from "@football/schemas";
import { LinkedAccountsService, preparePassword } from "../accounts/linked-accounts.service.js";
import { AuditService } from "../audit/audit.service.js";
import { PrismaService } from "../database/prisma.service.js";
import type { Prisma } from "../generated/prisma/client.js";
import { standingsRules } from "../results/access.js";
import { tournamentFixtures } from "../results/tournament-fixtures.js";

type Tx = Prisma.TransactionClient;

const TOURNAMENT_NOT_FOUND = "Tournament not found.";
const PERSONAL_FIELDS = ["name", "email"] as const;

/**
 * Referees and their appointments (R1 to R3; decision 0018 §6). The organiser who owns a
 * tournament manages its referees; a referee sees only the matches they are appointed to.
 */
@Injectable()
export class RefereesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly accounts: LinkedAccountsService,
  ) {}

  async board(user: CurrentUser, tournamentId: string): Promise<RefereeBoard> {
    const t = await owned(this.prisma, user, tournamentId);
    const [access, appointments, { fixtures }] = await Promise.all([
      this.prisma.refereeAccess.findMany({
        where: { tournamentId },
        include: { user: { select: { id: true, name: true, email: true } } },
      }),
      this.prisma.refereeAppointment.findMany({ where: { tournamentId } }),
      tournamentFixtures(this.prisma, tournamentId, standingsRules(t)),
    ]);
    const refereeOf = new Map(appointments.map((a) => [a.fixtureId, a.userId]));
    const resettable = await this.accounts.resettable(
      this.prisma,
      access.map((a) => a.userId),
      user.id,
    );
    const names = new Map(access.map((a) => [a.userId, a.user.name]));
    const matches = inKickOffOrder(fixtures).map((f) => ({
      ...toMatch(f),
      refereeId: refereeOf.get(f.id) ?? null,
    }));
    const localTime = new Map(
      fixtures.flatMap((f) =>
        f.placement ? [[Date.parse(f.placement.startsAt), `${f.placement.time}`] as const] : [],
      ),
    );
    const warnings = refereeClashes(
      matches.flatMap((m) =>
        m.refereeId && m.status !== "cancelled"
          ? [
              {
                fixtureId: m.fixtureId,
                label: `${m.ageGroupName} ${m.label}`,
                refereeId: m.refereeId,
                refereeName: names.get(m.refereeId) ?? "A referee",
                start: m.placement ? Date.parse(m.placement.startsAt) : null,
              },
            ]
          : [],
      ),
      t.matchMinutes,
      (ms) => localTime.get(ms) ?? new Date(ms).toISOString(),
    );
    return {
      tournament: { id: t.id, name: t.name },
      referees: access
        .map((a) => ({
          ...a.user,
          canResetPassword: resettable.has(a.userId),
          appointments: appointments.filter((x) => x.userId === a.userId).length,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      matches,
      warnings,
    };
  }

  /** Adds a referee to the tournament, creating the account if needed (R1, A4). */
  async add(
    user: CurrentUser,
    tournamentId: string,
    input: AccountInput,
  ): Promise<RefereeAccountResult> {
    const prepared = await preparePassword();
    let password: string | null = null;
    await this.prisma.$transaction(async (tx) => {
      await owned(tx, user, tournamentId);
      const linked = await this.accounts.findOrCreate(tx, input, "REFEREE", prepared, {
        userId: user.id,
      });
      const existing = await tx.refereeAccess.findUnique({
        where: { tournamentId_userId: { tournamentId, userId: linked.user.id } },
      });
      if (existing) throw new ConflictException(`${linked.user.name} is already a referee here.`);
      await tx.refereeAccess.create({ data: { tournamentId, userId: linked.user.id } });
      await this.audit.record(tx, {
        actor: { userId: user.id },
        tournamentId,
        action: "referee.grant",
        entityType: "user",
        entityId: linked.user.id,
        after: { name: linked.user.name, email: linked.user.email },
        personalFields: PERSONAL_FIELDS,
      });
      password = linked.password;
    });
    return { board: await this.board(user, tournamentId), password };
  }

  /** Removes a referee from the tournament, and with them their appointments in it. */
  async remove(user: CurrentUser, tournamentId: string, userId: string): Promise<RefereeBoard> {
    await this.prisma.$transaction(async (tx) => {
      await owned(tx, user, tournamentId);
      const appointments = await tx.refereeAppointment.findMany({
        where: { tournamentId, userId },
        select: { fixtureId: true },
      });
      const removed = await tx.refereeAccess.deleteMany({ where: { tournamentId, userId } });
      if (removed.count === 0) throw new NotFoundException("Referee not found.");
      await this.audit.record(tx, {
        actor: { userId: user.id },
        tournamentId,
        action: "referee.revoke",
        entityType: "user",
        entityId: userId,
        before: { appointments: appointments.map((a) => a.fixtureId) },
      });
    });
    return this.board(user, tournamentId);
  }

  async newPassword(
    user: CurrentUser,
    tournamentId: string,
    userId: string,
  ): Promise<NewPasswordResult> {
    const prepared = await preparePassword();
    const password = await this.prisma.$transaction(async (tx) => {
      await owned(tx, user, tournamentId);
      const access = await tx.refereeAccess.findUnique({
        where: { tournamentId_userId: { tournamentId, userId } },
      });
      if (!access) throw new NotFoundException("Referee not found.");
      return this.accounts.resetPassword(
        tx,
        userId,
        user.id,
        prepared,
        { userId: user.id },
        tournamentId,
      );
    });
    return { password };
  }

  /** Appoints a referee to a match, replacing any other, or clears it (R2). */
  async appoint(
    user: CurrentUser,
    tournamentId: string,
    fixtureId: string,
    refereeId: string | null,
  ): Promise<RefereeBoard> {
    await this.prisma.$transaction(async (tx) => {
      await owned(tx, user, tournamentId);
      const fixture = await tx.fixture.findFirst({
        where: { id: fixtureId, ageGroup: { tournamentId } },
        select: { id: true, label: true, referee: { select: { userId: true } } },
      });
      if (!fixture) throw new NotFoundException("Match not found.");
      const before = fixture.referee?.userId ?? null;
      if (before === refereeId) return;
      if (refereeId === null) {
        await tx.refereeAppointment.delete({ where: { fixtureId } });
      } else {
        const access = await tx.refereeAccess.findUnique({
          where: { tournamentId_userId: { tournamentId, userId: refereeId } },
        });
        if (!access) throw new NotFoundException("Referee not found.");
        await tx.refereeAppointment.upsert({
          where: { fixtureId },
          create: { fixtureId, tournamentId, userId: refereeId },
          update: { userId: refereeId, appointedAt: new Date() },
        });
      }
      await this.audit.record(tx, {
        actor: { userId: user.id },
        tournamentId,
        action: "referee.appoint",
        entityType: "fixture",
        entityId: fixtureId,
        before: { refereeId: before, label: fixture.label },
        after: { refereeId, label: fixture.label },
      });
    });
    return this.board(user, tournamentId);
  }

  /** A referee's appointed matches in every tournament, soonest first (R3). */
  async myMatches(user: CurrentUser): Promise<MyMatch[]> {
    const appointments = await this.prisma.refereeAppointment.findMany({
      where: { userId: user.id },
      select: { fixtureId: true, tournamentId: true },
    });
    const byTournament = new Map<string, Set<string>>();
    for (const a of appointments) {
      const set = byTournament.get(a.tournamentId) ?? new Set();
      set.add(a.fixtureId);
      byTournament.set(a.tournamentId, set);
    }
    const lists = await Promise.all(
      [...byTournament].map(async ([tournamentId, ids]) => {
        const t = await this.prisma.tournament.findUniqueOrThrow({ where: { id: tournamentId } });
        const { fixtures } = await tournamentFixtures(this.prisma, tournamentId, standingsRules(t));
        return fixtures
          .filter((f) => ids.has(f.id))
          .map((f) => ({ ...toMatch(f), tournament: { id: t.id, name: t.name } }));
      }),
    );
    return inKickOffOrder(lists.flat());
  }

  /**
   * Printable sheets for the organiser's matches (R4, K1): every match not cancelled, or
   * one age group's, or one referee's appointments, in kick-off order.
   */
  async sheets(
    user: CurrentUser,
    tournamentId: string,
    query: MatchSheetQuery,
  ): Promise<MatchSheet[]> {
    const t = await owned(this.prisma, user, tournamentId);
    const [appointments, { fixtures }] = await Promise.all([
      this.prisma.refereeAppointment.findMany({
        where: { tournamentId },
        select: {
          fixtureId: true,
          userId: true,
          access: { select: { user: { select: { name: true } } } },
        },
      }),
      tournamentFixtures(this.prisma, tournamentId, standingsRules(t)),
    ]);
    const referee = new Map(appointments.map((a) => [a.fixtureId, a]));
    const chosen = fixtures.filter(
      (f) =>
        f.status !== "cancelled" &&
        (!query.ageGroupId || f.ageGroupId === query.ageGroupId) &&
        (!query.refereeId || referee.get(f.id)?.userId === query.refereeId),
    );
    const names = new Map(appointments.map((a) => [a.fixtureId, a.access.user.name]));
    return this.toSheets({ id: t.id, name: t.name }, inKickOffOrder(chosen), names);
  }

  /** A referee's own sheets: every appointed match not cancelled, soonest first (R4). */
  async mySheets(user: CurrentUser): Promise<MatchSheet[]> {
    const appointments = await this.prisma.refereeAppointment.findMany({
      where: { userId: user.id },
      select: {
        fixtureId: true,
        tournamentId: true,
        access: { select: { user: { select: { name: true } } } },
      },
    });
    const names = new Map(appointments.map((a) => [a.fixtureId, a.access.user.name]));
    const tournamentIds = [...new Set(appointments.map((a) => a.tournamentId))];
    const lists = await Promise.all(
      tournamentIds.map(async (tournamentId) => {
        const t = await this.prisma.tournament.findUniqueOrThrow({ where: { id: tournamentId } });
        const { fixtures } = await tournamentFixtures(this.prisma, tournamentId, standingsRules(t));
        const mine = fixtures.filter((f) => names.has(f.id) && f.status !== "cancelled");
        return this.toSheets({ id: t.id, name: t.name }, mine, names);
      }),
    );
    return inKickOffOrder(lists.flat());
  }

  private async toSheets(
    tournament: { id: string; name: string },
    fixtures: readonly DeskFixture[],
    refereeNames: Map<string, string>,
  ): Promise<MatchSheet[]> {
    const teamIds = [
      ...new Set(fixtures.flatMap((f) => [f.home.id, f.away.id]).filter((x) => x !== null)),
    ];
    const players =
      teamIds.length === 0
        ? []
        : await this.prisma.player.findMany({
            where: { teamEntryId: { in: teamIds } },
            select: { teamEntryId: true, shirtNumber: true, fullName: true },
            orderBy: [...SQUAD_ORDER],
          });
    const squad = (teamId: string | null) =>
      players
        .filter((p) => p.teamEntryId === teamId)
        .map((p) => ({ shirtNumber: p.shirtNumber, fullName: p.fullName }));
    return fixtures.map((f) => ({
      ...toMatch(f),
      tournament,
      ageGroupId: f.ageGroupId,
      knockout: f.stage !== "POOL",
      refereeName: refereeNames.get(f.id) ?? null,
      home: { ...f.home, squad: squad(f.home.id) },
      away: { ...f.away, squad: squad(f.away.id) },
    }));
  }
}

/** Players in shirt order, as the public team page shows them (rule 11). */
const SQUAD_ORDER = [
  { shirtNumber: { sort: "asc", nulls: "last" } },
  { fullName: "asc" },
] as const satisfies Prisma.PlayerOrderByWithRelationInput[];

async function owned(db: Tx, user: CurrentUser, tournamentId: string) {
  const t = await db.tournament.findFirst({ where: { id: tournamentId, organiserId: user.id } });
  if (!t) throw new NotFoundException(TOURNAMENT_NOT_FOUND);
  return t;
}

function toMatch(f: DeskFixture): RefereeMatch {
  return {
    fixtureId: f.id,
    ageGroupName: f.ageGroupName,
    label: f.label,
    home: f.home,
    away: f.away,
    status: f.status,
    matchDay: f.matchDay,
    placement: f.placement,
  };
}

/** Placed matches by kick-off, then matches with only a day, then the rest, keeping order. */
function inKickOffOrder<
  T extends { placement: { startsAt: string } | null; matchDay: string | null },
>(list: readonly T[]): T[] {
  const key = (m: T) =>
    m.placement ? `0 ${m.placement.startsAt}` : m.matchDay ? `1 ${m.matchDay}` : "2";
  return list
    .map((m, i) => ({ m, i }))
    .sort((a, b) => key(a.m).localeCompare(key(b.m)) || a.i - b.i)
    .map(({ m }) => m);
}
