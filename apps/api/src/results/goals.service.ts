import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { CurrentUser, Goal, MatchGoals, Side } from "@football/schemas";
import { AuditService } from "../audit/audit.service.js";
import { PrismaService } from "../database/prisma.service.js";
import type { Prisma } from "../generated/prisma/client.js";
import { accessibleTournament } from "./access.js";

type Tx = Prisma.TransactionClient;

const NOT_FOUND = "Match not found.";
const NO_RESULT = "Save the score first: scorers are recorded for a played result.";

/**
 * Goal scorers (J13; decision 0019), recorded at the desk after the result: a squad
 * player, an own goal or "unknown", never more than the side's goals. Optional, replaced
 * as a whole (so saving twice is harmless), and audited. Organisers and desk volunteers.
 */
@Injectable()
export class GoalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async get(user: CurrentUser, tournamentId: string, fixtureId: string): Promise<MatchGoals> {
    await accessibleTournament(this.prisma, user, tournamentId);
    return this.load(this.prisma, tournamentId, fixtureId);
  }

  async set(
    user: CurrentUser,
    tournamentId: string,
    fixtureId: string,
    goals: readonly Goal[],
  ): Promise<MatchGoals> {
    await accessibleTournament(this.prisma, user, tournamentId);
    return this.prisma.$transaction(async (tx) => {
      const before = await this.load(tx, tournamentId, fixtureId);
      const result = await tx.result.findUnique({ where: { fixtureId } });
      if (!result) throw new ConflictException(NO_RESULT);

      for (const side of ["HOME", "AWAY"] as const) {
        const mine = goals.filter((g) => g.side === side);
        const s = side === "HOME" ? before.home : before.away;
        if (mine.length > s.goals) {
          throw new BadRequestException(
            `${s.name} scored ${s.goals}: there cannot be ${mine.length} scorers.`,
          );
        }
        const squad = new Set(s.players.map((p) => p.id));
        if (mine.some((g) => g.playerId !== null && !squad.has(g.playerId))) {
          throw new BadRequestException(`Choose scorers for ${s.name} from its squad.`);
        }
      }

      await tx.goal.deleteMany({ where: { resultId: result.id } });
      if (goals.length > 0) {
        await tx.goal.createMany({
          data: goals.map((g, position) => ({
            resultId: result.id,
            side: g.side,
            position,
            kind: g.kind,
            playerId: g.playerId,
          })),
        });
      }
      const after = await this.load(tx, tournamentId, fixtureId);
      if (JSON.stringify(after.goals) !== JSON.stringify(before.goals)) {
        await this.audit.record(tx, {
          actor: { userId: user.id },
          tournamentId,
          action: "fixture.goals",
          entityType: "fixture",
          entityId: fixtureId,
          before: { goals: described(before) },
          after: { goals: described(after) },
        });
      }
      return after;
    });
  }

  /** The match's two teams with their squads and goals, and its scorers in order. */
  private async load(db: Tx, tournamentId: string, fixtureId: string): Promise<MatchGoals> {
    const f = await db.fixture.findFirst({
      where: { id: fixtureId, ageGroup: { tournamentId } },
      include: { result: { include: { goals: { orderBy: { position: "asc" } } } } },
    });
    if (!f) throw new NotFoundException(NOT_FOUND);
    const r = f.result;
    if (!r || r.outcome !== "PLAYED") throw new ConflictException(NO_RESULT);
    const homeId = r.homeTeamId ?? f.homeTeamId;
    const awayId = r.awayTeamId ?? f.awayTeamId;
    if (!homeId || !awayId) throw new ConflictException(NO_RESULT);
    const teams = await db.teamEntry.findMany({
      where: { id: { in: [homeId, awayId] } },
      select: {
        id: true,
        name: true,
        players: {
          select: { id: true, fullName: true, shirtNumber: true },
          orderBy: [{ shirtNumber: { sort: "asc", nulls: "last" } }, { fullName: "asc" }],
        },
      },
    });
    const side = (teamId: string, goals: number) => {
      const t = teams.find((x) => x.id === teamId);
      if (!t) throw new NotFoundException(NOT_FOUND);
      return { teamId, name: t.name, goals, players: t.players };
    };
    return {
      fixtureId,
      label: f.label,
      home: side(homeId, r.homeGoals),
      away: side(awayId, r.awayGoals),
      goals: r.goals.map((g) => ({ side: g.side, kind: g.kind, playerId: g.playerId })),
    };
  }
}

/** Scorers for the audit log: side, kind and the player's name (names are not personal fields here). */
function described(m: MatchGoals) {
  const names = new Map(
    [...m.home.players, ...m.away.players].map((p) => [p.id, p.fullName] as const),
  );
  return m.goals.map((g) => ({
    side: g.side,
    kind: g.kind,
    ...(g.playerId ? { playerId: g.playerId, player: names.get(g.playerId) ?? null } : {}),
  }));
}

/**
 * After a result changes (G4): each side keeps its scorers only while they still fit its
 * goals and the teams are the same; otherwise that side's scorers are cleared. Returns
 * the sides cleared, for the result's audit entry.
 */
export async function trimGoals(
  tx: Tx,
  fixtureId: string,
  result: { homeGoals: number; awayGoals: number; outcome: string } | null,
  teamsChanged: boolean,
): Promise<Side[]> {
  const row = await tx.result.findUnique({
    where: { fixtureId },
    select: { id: true, goals: { select: { side: true } } },
  });
  if (!row || row.goals.length === 0) return [];
  const cleared: Side[] = [];
  for (const side of ["HOME", "AWAY"] as const) {
    const count = row.goals.filter((g) => g.side === side).length;
    if (count === 0) continue;
    const goals = side === "HOME" ? result?.homeGoals : result?.awayGoals;
    if (!result || result.outcome !== "PLAYED" || teamsChanged || count > (goals ?? 0)) {
      cleared.push(side);
    }
  }
  if (cleared.length > 0) {
    await tx.goal.deleteMany({ where: { resultId: row.id, side: { in: cleared } } });
  }
  return cleared;
}
