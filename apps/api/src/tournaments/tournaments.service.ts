import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import type {
  CurrentUser,
  PitchDetails,
  StandingsRulesValues,
  TournamentDetail,
  TournamentDetails,
  TournamentSummary,
  VenueDetails,
} from "@football/schemas";
import { AuditService } from "../audit/audit.service.js";
import { assertOrganiser } from "../auth/roles.js";
import { fromIsoDate, isUniqueViolation, toIsoDate } from "../common/prisma-errors.js";
import { PrismaService } from "../database/prisma.service.js";
import type { Prisma } from "../generated/prisma/client.js";

type Tx = Prisma.TransactionClient;

const TOURNAMENT_NOT_FOUND = "Tournament not found.";

/**
 * Tournaments, venues and pitches (B1). Every lookup is filtered by the signed-in
 * organiser; anything else is "not found" (A3; decision 0004 §5). Every change is
 * audited in the same transaction (L1).
 */
@Injectable()
export class TournamentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(user: CurrentUser): Promise<TournamentSummary[]> {
    const rows = await this.prisma.tournament.findMany({
      where: { organiserId: user.id },
      orderBy: [{ startDate: "desc" }, { name: "asc" }],
    });
    return rows.map(toSummary);
  }

  async get(user: CurrentUser, tournamentId: string): Promise<TournamentDetail> {
    const row = await this.prisma.tournament.findFirst({
      where: { id: tournamentId, organiserId: user.id },
      include: {
        ageGroups: {
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
          include: {
            pools: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }] },
            _count: { select: { teamEntries: { where: { status: "CONFIRMED" } } } },
          },
        },
        venues: {
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
          include: { pitches: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }] } },
        },
      },
    });
    if (!row) throw new NotFoundException(TOURNAMENT_NOT_FOUND);
    return {
      ...toSummary(row),
      rules: toRules(row),
      venues: row.venues.map((v) => ({
        id: v.id,
        name: v.name,
        address: v.address,
        pitches: v.pitches.map((p) => ({ id: p.id, name: p.name })),
      })),
      ageGroups: row.ageGroups.map((a) => ({
        id: a.id,
        name: a.name,
        teamCap: a.teamCap,
        format: a.format,
        standingsPublic: a.standingsPublic,
        teamCount: a._count.teamEntries,
        drawLocked: a.drawLockedAt !== null,
        pools: a.pools.map((p) => ({ id: p.id, name: p.name })),
      })),
    };
  }

  async create(user: CurrentUser, input: TournamentDetails): Promise<TournamentDetail> {
    assertOrganiser(user);
    const id = await this.prisma.$transaction(async (tx) => {
      const row = await tx.tournament.create({ data: { organiserId: user.id, ...toRow(input) } });
      await this.audit.record(tx, {
        actor: { userId: user.id },
        tournamentId: row.id,
        action: "tournament.create",
        entityType: "tournament",
        entityId: row.id,
        after: toSummary(row),
      });
      return row.id;
    });
    return this.get(user, id);
  }

  async update(
    user: CurrentUser,
    tournamentId: string,
    input: TournamentDetails,
  ): Promise<TournamentDetail> {
    await this.prisma.$transaction(async (tx) => {
      const before = await this.findOwned(tx, user, tournamentId);
      const after = await tx.tournament.update({ where: { id: before.id }, data: toRow(input) });
      await this.audit.record(tx, {
        actor: { userId: user.id },
        tournamentId,
        action: "tournament.update",
        entityType: "tournament",
        entityId: tournamentId,
        before: toSummary(before),
        after: toSummary(after),
      });
    });
    return this.get(user, tournamentId);
  }

  /** Standings rules (B3, H1; decision 0006). Standings are derived, so nothing else changes. */
  updateRules(
    user: CurrentUser,
    tournamentId: string,
    input: StandingsRulesValues,
  ): Promise<TournamentDetail> {
    return this.change(user, tournamentId, "", async (tx) => {
      const before = await this.findOwned(tx, user, tournamentId);
      const after = await tx.tournament.update({
        where: { id: tournamentId },
        data: {
          pointsWin: input.points.win,
          pointsDraw: input.points.draw,
          pointsLoss: input.points.loss,
          tiebreakers: input.tiebreakers,
          reapplyHeadToHead: input.reapplyHeadToHead,
        },
      });
      return {
        action: "tournament.rules",
        entityType: "tournament",
        entityId: tournamentId,
        before: toRules(before),
        after: toRules(after),
      };
    });
  }

  // ---------- Venues ----------

  async addVenue(user: CurrentUser, tournamentId: string, input: VenueDetails) {
    return this.change(
      user,
      tournamentId,
      `A venue named "${input.name}" already exists.`,
      async (tx) => {
        const last = await tx.venue.aggregate({
          where: { tournamentId },
          _max: { sortOrder: true },
        });
        const venue = await tx.venue.create({
          data: { tournamentId, ...input, sortOrder: (last._max.sortOrder ?? -1) + 1 },
        });
        return {
          action: "venue.create",
          entityType: "venue",
          entityId: venue.id,
          after: venueAudit(venue),
        };
      },
    );
  }

  async updateVenue(user: CurrentUser, tournamentId: string, venueId: string, input: VenueDetails) {
    return this.change(
      user,
      tournamentId,
      `A venue named "${input.name}" already exists.`,
      async (tx) => {
        const before = await this.findVenue(tx, tournamentId, venueId);
        const after = await tx.venue.update({ where: { id: venueId }, data: input });
        return {
          action: "venue.update",
          entityType: "venue",
          entityId: venueId,
          before: venueAudit(before),
          after: venueAudit(after),
        };
      },
    );
  }

  /** Deletes a venue and its pitches. (From Phase 9, pitches with matches placed are kept.) */
  async deleteVenue(user: CurrentUser, tournamentId: string, venueId: string) {
    return this.change(user, tournamentId, "", async (tx) => {
      const before = await this.findVenue(tx, tournamentId, venueId);
      const pitches = await tx.pitch.findMany({ where: { venueId }, select: { name: true } });
      await tx.venue.delete({ where: { id: venueId } });
      return {
        action: "venue.delete",
        entityType: "venue",
        entityId: venueId,
        before: { ...venueAudit(before), pitches: pitches.map((p) => p.name) },
      };
    });
  }

  // ---------- Pitches ----------

  async addPitch(user: CurrentUser, tournamentId: string, venueId: string, input: PitchDetails) {
    return this.change(
      user,
      tournamentId,
      `A pitch named "${input.name}" already exists at this venue.`,
      async (tx) => {
        await this.findVenue(tx, tournamentId, venueId);
        const last = await tx.pitch.aggregate({ where: { venueId }, _max: { sortOrder: true } });
        const pitch = await tx.pitch.create({
          data: { venueId, name: input.name, sortOrder: (last._max.sortOrder ?? -1) + 1 },
        });
        return {
          action: "pitch.create",
          entityType: "pitch",
          entityId: pitch.id,
          after: pitchAudit(pitch),
        };
      },
    );
  }

  async updatePitch(
    user: CurrentUser,
    tournamentId: string,
    venueId: string,
    pitchId: string,
    input: PitchDetails,
  ) {
    return this.change(
      user,
      tournamentId,
      `A pitch named "${input.name}" already exists at this venue.`,
      async (tx) => {
        const before = await this.findPitch(tx, tournamentId, venueId, pitchId);
        const after = await tx.pitch.update({ where: { id: pitchId }, data: { name: input.name } });
        return {
          action: "pitch.update",
          entityType: "pitch",
          entityId: pitchId,
          before: pitchAudit(before),
          after: pitchAudit(after),
        };
      },
    );
  }

  async deletePitch(user: CurrentUser, tournamentId: string, venueId: string, pitchId: string) {
    return this.change(user, tournamentId, "", async (tx) => {
      const before = await this.findPitch(tx, tournamentId, venueId, pitchId);
      await tx.pitch.delete({ where: { id: pitchId } });
      return {
        action: "pitch.delete",
        entityType: "pitch",
        entityId: pitchId,
        before: pitchAudit(before),
      };
    });
  }

  // ---------- Helpers ----------

  /** Loads the tournament only if the user owns it; otherwise "not found" (A3). */
  async findOwned(tx: Tx, user: CurrentUser, tournamentId: string) {
    const row = await tx.tournament.findFirst({
      where: { id: tournamentId, organiserId: user.id },
    });
    if (!row) throw new NotFoundException(TOURNAMENT_NOT_FOUND);
    return row;
  }

  private async findVenue(tx: Tx, tournamentId: string, venueId: string) {
    const venue = await tx.venue.findFirst({ where: { id: venueId, tournamentId } });
    if (!venue) throw new NotFoundException("Venue not found.");
    return venue;
  }

  private async findPitch(tx: Tx, tournamentId: string, venueId: string, pitchId: string) {
    const pitch = await tx.pitch.findFirst({
      where: { id: pitchId, venueId, venue: { tournamentId } },
    });
    if (!pitch) throw new NotFoundException("Pitch not found.");
    return pitch;
  }

  /**
   * Runs a change to something inside a tournament in one transaction: checks the user
   * owns the tournament, applies the change, writes its audit entry, and returns the
   * updated tournament. A unique-constraint violation becomes 409 with `duplicateMessage`.
   */
  async change(
    user: CurrentUser,
    tournamentId: string,
    duplicateMessage: string,
    apply: (tx: Tx) => Promise<{
      action: string;
      entityType: string;
      entityId: string;
      before?: Record<string, unknown>;
      after?: Record<string, unknown>;
    }>,
  ): Promise<TournamentDetail> {
    try {
      await this.prisma.$transaction(async (tx) => {
        await this.findOwned(tx, user, tournamentId);
        const entry = await apply(tx);
        await this.audit.record(tx, { actor: { userId: user.id }, tournamentId, ...entry });
      });
    } catch (error) {
      if (duplicateMessage && isUniqueViolation(error))
        throw new ConflictException(duplicateMessage);
      throw error;
    }
    return this.get(user, tournamentId);
  }
}

function toRow(input: TournamentDetails) {
  return {
    name: input.name,
    startDate: fromIsoDate(input.startDate),
    endDate: fromIsoDate(input.endDate),
    timeZone: input.timeZone,
  };
}

function toSummary(row: {
  id: string;
  name: string;
  startDate: Date;
  endDate: Date;
  timeZone: string;
}): TournamentSummary {
  return {
    id: row.id,
    name: row.name,
    startDate: toIsoDate(row.startDate),
    endDate: toIsoDate(row.endDate),
    timeZone: row.timeZone,
  };
}

function venueAudit(v: { name: string; address: string | null }) {
  return { name: v.name, address: v.address };
}

function pitchAudit(p: { name: string; venueId: string }) {
  return { name: p.name, venueId: p.venueId };
}

function toRules(row: {
  pointsWin: number;
  pointsDraw: number;
  pointsLoss: number;
  tiebreakers: string[];
  reapplyHeadToHead: boolean;
}): StandingsRulesValues {
  return {
    points: { win: row.pointsWin, draw: row.pointsDraw, loss: row.pointsLoss },
    // The database check allows only known tiebreakers.
    tiebreakers: row.tiebreakers as StandingsRulesValues["tiebreakers"],
    reapplyHeadToHead: row.reapplyHeadToHead,
  };
}
