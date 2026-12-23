import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { squadWarnings } from "@football/engine";
import type {
  AccountInput,
  CurrentUser,
  ManagedTeam,
  NewPasswordResult,
  PlayerDetails,
  Squad,
  SquadAccountResult,
  SquadOverview,
} from "@football/schemas";
import {
  LinkedAccountsService,
  preparePassword,
  type PreparedPassword,
} from "../accounts/linked-accounts.service.js";
import { AuditService, type AuditRecord } from "../audit/audit.service.js";
import { fromIsoDate, isUniqueViolation, toIsoDate } from "../common/prisma-errors.js";
import { PrismaService } from "../database/prisma.service.js";
import type { Prisma } from "../generated/prisma/client.js";

type Tx = Prisma.TransactionClient;
type Entry = Omit<AuditRecord, "actor" | "tournamentId">;

const TEAM_NOT_FOUND = "Team not found.";
/** Children's personal data: audited as "changed", never by value (rule 11; decision 0018 §5). */
const PLAYER_PERSONAL_FIELDS = [
  "fullName",
  "birthDate",
  "passportNumber",
  "passportExpiry",
] as const;
const MANAGER_PERSONAL_FIELDS = ["name", "email"] as const;

const TEAM_INCLUDE = {
  club: { select: { name: true } },
  ageGroup: {
    select: {
      id: true,
      name: true,
      bornOnOrAfter: true,
      tournament: {
        select: { id: true, name: true, startDate: true, endDate: true, organiserId: true },
      },
    },
  },
} as const;

/**
 * Team squads and their managers (A4, P1 to P4; decision 0018). A team is visible to the
 * organiser who owns its tournament and to its managers; anyone else gets "not found".
 */
@Injectable()
export class SquadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly accounts: LinkedAccountsService,
  ) {}

  async myTeams(user: CurrentUser): Promise<ManagedTeam[]> {
    const rows = await this.prisma.teamManager.findMany({
      where: { userId: user.id },
      include: {
        teamEntry: {
          include: { ...TEAM_INCLUDE, _count: { select: { players: true } } },
        },
      },
    });
    return rows
      .map(({ teamEntry: t }) => ({
        id: t.id,
        name: t.name,
        clubName: t.club.name,
        ageGroupName: t.ageGroup.name,
        tournamentName: t.ageGroup.tournament.name,
        playerCount: t._count.players,
      }))
      .sort(
        (a, b) =>
          a.tournamentName.localeCompare(b.tournamentName) ||
          a.ageGroupName.localeCompare(b.ageGroupName) ||
          a.name.localeCompare(b.name),
      );
  }

  /**
   * Every team's squad state in one of the organiser's tournaments (P2, P3). Only the
   * organiser sees it; anyone else gets "not found". Withdrawn teams are listed too.
   */
  async overview(user: CurrentUser, tournamentId: string): Promise<SquadOverview> {
    const tournament = await this.prisma.tournament.findFirst({
      where: { id: tournamentId, organiserId: user.id },
      select: {
        id: true,
        name: true,
        endDate: true,
        ageGroups: {
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
          select: {
            id: true,
            name: true,
            bornOnOrAfter: true,
            teamEntries: {
              orderBy: { name: "asc" },
              select: {
                id: true,
                name: true,
                status: true,
                club: { select: { name: true } },
                _count: { select: { managers: true } },
                players: {
                  orderBy: [{ shirtNumber: { sort: "asc", nulls: "last" } }, { fullName: "asc" }],
                },
              },
            },
          },
        },
      },
    });
    if (!tournament) throw new NotFoundException("Tournament not found.");
    const lastDay = toIsoDate(tournament.endDate);
    return {
      tournament: { id: tournament.id, name: tournament.name },
      ageGroups: tournament.ageGroups.map((ag) => {
        const bornOnOrAfter = dateKey(ag.bornOnOrAfter);
        return {
          id: ag.id,
          name: ag.name,
          bornOnOrAfter,
          teams: ag.teamEntries.map((t) => {
            const players = t.players.map(toPlayer);
            const withPassport = players.filter((p) => p.passportNumber !== null);
            const checked = withPassport.filter((p) => p.passportCheckedAt !== null).length;
            return {
              id: t.id,
              name: t.name,
              clubName: t.club.name,
              status: t.status,
              players: players.length,
              managers: t._count.managers,
              passportsChecked: checked,
              passportsToCheck: withPassport.length - checked,
              warnings: squadWarnings(players, { bornOnOrAfter, lastDay }),
            };
          }),
        };
      }),
    };
  }

  async get(user: CurrentUser, teamId: string): Promise<Squad> {
    return this.read(this.prisma, user, teamId);
  }

  addPlayer(user: CurrentUser, teamId: string, input: PlayerDetails): Promise<Squad> {
    return this.change(user, teamId, input.shirtNumber, async (tx) => {
      const player = await tx.player.create({ data: { teamEntryId: teamId, ...toRow(input) } });
      return {
        action: "player.create",
        entityType: "player",
        entityId: player.id,
        after: snapshot(player),
        personalFields: PLAYER_PERSONAL_FIELDS,
      };
    });
  }

  updatePlayer(
    user: CurrentUser,
    teamId: string,
    playerId: string,
    input: PlayerDetails,
  ): Promise<Squad> {
    return this.change(user, teamId, input.shirtNumber, async (tx) => {
      const before = await findPlayer(tx, teamId, playerId);
      const row = toRow(input);
      // New passport details need checking again (P2).
      const passportChanged =
        before.passportNumber !== row.passportNumber ||
        dateKey(before.passportExpiry) !== dateKey(row.passportExpiry);
      const after = await tx.player.update({
        where: { id: playerId },
        data: {
          ...row,
          ...(passportChanged ? { passportCheckedAt: null, passportCheckedById: null } : {}),
        },
      });
      return {
        action: "player.update",
        entityType: "player",
        entityId: playerId,
        before: snapshot(before),
        after: snapshot(after),
        personalFields: PLAYER_PERSONAL_FIELDS,
      };
    });
  }

  removePlayer(user: CurrentUser, teamId: string, playerId: string): Promise<Squad> {
    return this.change(user, teamId, null, async (tx) => {
      const before = await findPlayer(tx, teamId, playerId);
      await tx.player.delete({ where: { id: playerId } });
      return {
        action: "player.delete",
        entityType: "player",
        entityId: playerId,
        before: snapshot(before),
        personalFields: PLAYER_PERSONAL_FIELDS,
      };
    });
  }

  /** Only the organiser marks a passport as checked (P2). */
  checkPassport(
    user: CurrentUser,
    teamId: string,
    playerId: string,
    checked: boolean,
  ): Promise<Squad> {
    return this.change(
      user,
      teamId,
      null,
      async (tx) => {
        const before = await findPlayer(tx, teamId, playerId);
        if (checked && before.passportNumber === null) {
          throw new ConflictException(`Add ${before.fullName}'s passport number first.`);
        }
        const after = await tx.player.update({
          where: { id: playerId },
          data: checked
            ? {
                passportCheckedAt: before.passportCheckedAt ?? new Date(),
                passportCheckedById: user.id,
              }
            : { passportCheckedAt: null, passportCheckedById: null },
        });
        return {
          action: "player.passport-check",
          entityType: "player",
          entityId: playerId,
          before: { passportChecked: before.passportCheckedAt !== null },
          after: { passportChecked: after.passportCheckedAt !== null },
        };
      },
      true,
    );
  }

  /** Gives a team manager access, creating the account if needed (A4). */
  async addManager(
    user: CurrentUser,
    teamId: string,
    input: AccountInput,
  ): Promise<SquadAccountResult> {
    const prepared = await preparePassword();
    let password: string | null = null;
    await this.prisma.$transaction(async (tx) => {
      const team = await this.access(tx, user, teamId, true);
      const linked = await this.accounts.findOrCreate(tx, input, "TEAM_MANAGER", prepared, {
        userId: user.id,
      });
      const existing = await tx.teamManager.findUnique({
        where: { teamEntryId_userId: { teamEntryId: teamId, userId: linked.user.id } },
      });
      if (existing) {
        throw new ConflictException(`${linked.user.name} already manages ${team.name}.`);
      }
      await tx.teamManager.create({ data: { teamEntryId: teamId, userId: linked.user.id } });
      await this.audit.record(tx, {
        actor: { userId: user.id },
        tournamentId: team.ageGroup.tournament.id,
        action: "team-manager.grant",
        entityType: "team",
        entityId: teamId,
        after: { userId: linked.user.id, name: linked.user.name, email: linked.user.email },
        personalFields: MANAGER_PERSONAL_FIELDS,
      });
      password = linked.password;
    });
    return { squad: await this.get(user, teamId), password };
  }

  async removeManager(user: CurrentUser, teamId: string, userId: string): Promise<Squad> {
    await this.prisma.$transaction(async (tx) => {
      const team = await this.access(tx, user, teamId, true);
      const removed = await tx.teamManager.deleteMany({ where: { teamEntryId: teamId, userId } });
      if (removed.count === 0) throw new NotFoundException("Team manager not found.");
      await this.audit.record(tx, {
        actor: { userId: user.id },
        tournamentId: team.ageGroup.tournament.id,
        action: "team-manager.revoke",
        entityType: "team",
        entityId: teamId,
        before: { userId },
      });
    });
    return this.get(user, teamId);
  }

  async newManagerPassword(
    user: CurrentUser,
    teamId: string,
    userId: string,
  ): Promise<NewPasswordResult> {
    const prepared: PreparedPassword = await preparePassword();
    const password = await this.prisma.$transaction(async (tx) => {
      const team = await this.access(tx, user, teamId, true);
      const manages = await tx.teamManager.findUnique({
        where: { teamEntryId_userId: { teamEntryId: teamId, userId } },
      });
      if (!manages) throw new NotFoundException("Team manager not found.");
      return this.accounts.resetPassword(
        tx,
        userId,
        user.id,
        prepared,
        { userId: user.id },
        team.ageGroup.tournament.id,
      );
    });
    return { password };
  }

  // ---------- Helpers ----------

  /** The team, if the user owns its tournament or manages it; otherwise "not found". */
  private async access(tx: Tx, user: CurrentUser, teamId: string, organiserOnly = false) {
    const team = await tx.teamEntry.findFirst({
      where: {
        id: teamId,
        OR: [
          { ageGroup: { tournament: { organiserId: user.id } } },
          { managers: { some: { userId: user.id } } },
        ],
      },
      include: TEAM_INCLUDE,
    });
    if (!team) throw new NotFoundException(TEAM_NOT_FOUND);
    const organiser = team.ageGroup.tournament.organiserId === user.id;
    if (organiserOnly && !organiser) {
      throw new ForbiddenException("Only the organiser can do this.");
    }
    return { ...team, organiser };
  }

  private async read(db: Tx, user: CurrentUser, teamId: string): Promise<Squad> {
    const team = await this.access(db, user, teamId);
    const tournament = team.ageGroup.tournament;
    const [players, managers] = await Promise.all([
      db.player.findMany({
        where: { teamEntryId: teamId },
        orderBy: [{ shirtNumber: { sort: "asc", nulls: "last" } }, { fullName: "asc" }],
      }),
      team.organiser
        ? db.teamManager.findMany({
            where: { teamEntryId: teamId },
            include: { user: { select: { id: true, name: true, email: true } } },
          })
        : Promise.resolve([]),
    ]);
    const resettable = await this.accounts.resettable(
      db,
      managers.map((m) => m.userId),
      user.id,
    );
    const view = players.map(toPlayer);
    return {
      team: {
        id: team.id,
        name: team.name,
        clubName: team.club.name,
        status: team.status,
        ageGroup: {
          id: team.ageGroup.id,
          name: team.ageGroup.name,
          bornOnOrAfter: dateKey(team.ageGroup.bornOnOrAfter),
        },
        tournament: {
          id: tournament.id,
          name: tournament.name,
          startDate: toIsoDate(tournament.startDate),
          endDate: toIsoDate(tournament.endDate),
        },
      },
      access: team.organiser ? "organiser" : "manager",
      players: view,
      managers: managers
        .map((m) => ({ ...m.user, canResetPassword: resettable.has(m.userId) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      warnings: squadWarnings(view, {
        bornOnOrAfter: dateKey(team.ageGroup.bornOnOrAfter),
        lastDay: toIsoDate(tournament.endDate),
      }),
    };
  }

  /**
   * One change to a squad in one transaction with its audit entry, then the squad as it
   * is now. A shirt number already taken becomes 409.
   */
  private async change(
    user: CurrentUser,
    teamId: string,
    shirtNumber: number | null,
    apply: (tx: Tx) => Promise<Entry>,
    organiserOnly = false,
  ): Promise<Squad> {
    try {
      await this.prisma.$transaction(async (tx) => {
        const team = await this.access(tx, user, teamId, organiserOnly);
        const entry = await apply(tx);
        await this.audit.record(tx, {
          actor: { userId: user.id },
          tournamentId: team.ageGroup.tournament.id,
          ...entry,
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(`Shirt ${shirtNumber} is already taken in this team.`);
      }
      throw error;
    }
    return this.get(user, teamId);
  }
}

async function findPlayer(tx: Tx, teamId: string, playerId: string) {
  const player = await tx.player.findFirst({ where: { id: playerId, teamEntryId: teamId } });
  if (!player) throw new NotFoundException("Player not found.");
  return player;
}

function toRow(input: PlayerDetails) {
  return {
    fullName: input.fullName,
    birthDate: fromIsoDate(input.birthDate),
    shirtNumber: input.shirtNumber,
    passportNumber: input.passportNumber,
    passportExpiry: input.passportExpiry ? fromIsoDate(input.passportExpiry) : null,
  };
}

function dateKey(date: Date | null): string | null {
  return date ? toIsoDate(date) : null;
}

interface PlayerRow {
  id: string;
  teamEntryId: string;
  fullName: string;
  birthDate: Date;
  shirtNumber: number | null;
  passportNumber: string | null;
  passportExpiry: Date | null;
  passportCheckedAt: Date | null;
}

function toPlayer(p: PlayerRow) {
  return {
    id: p.id,
    fullName: p.fullName,
    birthDate: toIsoDate(p.birthDate),
    shirtNumber: p.shirtNumber,
    passportNumber: p.passportNumber,
    passportExpiry: dateKey(p.passportExpiry),
    passportCheckedAt: p.passportCheckedAt?.toISOString() ?? null,
  };
}

/** A player as audited; the personal fields are dropped by the audit service. */
function snapshot(p: PlayerRow) {
  return {
    teamId: p.teamEntryId,
    fullName: p.fullName,
    birthDate: toIsoDate(p.birthDate),
    shirtNumber: p.shirtNumber,
    passportNumber: p.passportNumber,
    passportExpiry: dateKey(p.passportExpiry),
    passportChecked: p.passportCheckedAt !== null,
  };
}
