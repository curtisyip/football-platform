import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { POOLS_4X4_CUP8_PLATE8, seedingMapProblems } from "@football/engine";
import type {
  PublicInfo,
  CurrentUser,
  PitchDetails,
  TournamentRulesValues,
  TournamentDetail,
  TournamentDetails,
  TournamentSummary,
  VenueDetails,
} from "@football/schemas";
import { DEFAULT_THEME, themeSchema } from "@football/schemas";
import { AuditService } from "../audit/audit.service.js";
import { assertOrganiser } from "../auth/roles.js";
import { fromIsoDate, isUniqueViolation, toIsoDate } from "../common/prisma-errors.js";
import { pairs } from "../common/seeding.js";
import { PrismaService } from "../database/prisma.service.js";
import type { Prisma } from "../generated/prisma/client.js";
import { standingsRules } from "../results/access.js";
import { assertBracketUntouched, loadAgeGroupState } from "../results/age-group-state.js";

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

  /** An organiser's own tournaments, or the ones a desk volunteer may score (A2, A3). */
  async list(user: CurrentUser): Promise<TournamentSummary[]> {
    const desk = user.role === "DESK";
    const rows = await this.prisma.tournament.findMany({
      where: desk ? { deskAccess: { some: { userId: user.id } } } : { organiserId: user.id },
      orderBy: [{ startDate: "desc" }, { name: "asc" }],
    });
    return rows.map((row) => toSummary(row, desk ? "desk" : "organiser"));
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
        deskAccess: { include: { user: { select: { id: true, name: true, email: true } } } },
      },
    });
    if (!row) throw new NotFoundException(TOURNAMENT_NOT_FOUND);
    return {
      ...toSummary(row, "organiser"),
      rules: toRules(row),
      publicInfo: toPublicInfo(row),
      deskVolunteers: row.deskAccess
        .map((d) => ({ id: d.user.id, name: d.user.name, email: d.user.email }))
        .sort((a, b) => a.name.localeCompare(b.name)),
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
        bornOnOrAfter: a.bornOnOrAfter ? toIsoDate(a.bornOnOrAfter) : null,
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
        after: toDetails(row),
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
        before: toDetails(before),
        after: toDetails(after),
      });
    });
    return this.get(user, tournamentId);
  }

  /**
   * The rule set (B3, H1, E5; decisions 0006, 0008 §2). Standings are derived, so a points
   * or tiebreaker change applies everywhere at once, unless it would change a knockout
   * match already played or under way. The seeding map applies to draws locked later.
   */
  updateRules(
    user: CurrentUser,
    tournamentId: string,
    input: TournamentRulesValues,
  ): Promise<TournamentDetail> {
    const problems = seedingMapProblems(input.seeding, POOLS_4X4_CUP8_PLATE8);
    if (problems.length > 0) throw new BadRequestException(problems.join(" "));
    return this.change(user, tournamentId, "", async (tx) => {
      const before = await this.findOwned(tx, user, tournamentId);
      const current = standingsRules(before);
      const next = {
        points: input.points,
        shootOut: {
          win: input.shootOuts.win,
          loss: input.shootOuts.loss,
          winnerGoal: input.shootOuts.winnerGoal,
        },
        tiebreakers: input.tiebreakers,
        reapplyHeadToHead: input.reapplyHeadToHead,
      };
      if (JSON.stringify(current) !== JSON.stringify(next)) {
        const locked = await tx.ageGroup.findMany({
          where: { tournamentId, drawLockedAt: { not: null } },
          select: { id: true, name: true },
        });
        for (const ageGroup of locked) {
          const state = await loadAgeGroupState(tx, ageGroup.id);
          assertBracketUntouched(state, { rules: current }, { rules: next }, ageGroup.name);
        }
      }
      const after = await tx.tournament.update({
        where: { id: tournamentId },
        data: {
          pointsWin: input.points.win,
          pointsDraw: input.points.draw,
          pointsLoss: input.points.loss,
          tiebreakers: input.tiebreakers,
          reapplyHeadToHead: input.reapplyHeadToHead,
          poolShootOuts: input.shootOuts.enabled,
          shootOutWin: input.shootOuts.win,
          shootOutLoss: input.shootOuts.loss,
          shootOutWinnerGoal: input.shootOuts.winnerGoal,
          forfeitGoals: input.forfeitGoals,
          matchMinutes: input.schedule.matchMinutes,
          minRestMinutes: input.schedule.minRestMinutes,
          cupSeeding: input.seeding.cup.flat(),
          plateSeeding: input.seeding.plate.flat(),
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

  /** The public home page's details (decision 0017). Audited like every change. */
  updatePublicInfo(
    user: CurrentUser,
    tournamentId: string,
    input: PublicInfo,
  ): Promise<TournamentDetail> {
    return this.change(user, tournamentId, "", async (tx) => {
      const before = await this.findOwned(tx, user, tournamentId);
      const after = await tx.tournament.update({ where: { id: tournamentId }, data: input });
      return {
        action: "tournament.public-info",
        entityType: "tournament",
        entityId: tournamentId,
        before: toPublicInfo(before),
        after: toPublicInfo(after),
      };
    });
  }

  // ---------- Desk access (A2; decision 0007 §1) ----------

  grantDeskAccess(user: CurrentUser, tournamentId: string, email: string) {
    return this.change(user, tournamentId, "", async (tx) => {
      const desk = await tx.user.findUnique({ where: { email } });
      if (!desk) {
        throw new ConflictException(
          `There is no account for ${email}. Desk accounts are created by hand first.`,
        );
      }
      if (desk.role !== "DESK") {
        throw new ConflictException(`${email} is not a desk account.`);
      }
      const existing = await tx.deskAccess.findUnique({
        where: { tournamentId_userId: { tournamentId, userId: desk.id } },
      });
      if (existing) throw new ConflictException(`${desk.name} already has desk access.`);
      await tx.deskAccess.create({ data: { tournamentId, userId: desk.id } });
      return {
        action: "desk-access.grant",
        entityType: "user",
        entityId: desk.id,
        after: { name: desk.name },
      };
    });
  }

  revokeDeskAccess(user: CurrentUser, tournamentId: string, userId: string) {
    return this.change(user, tournamentId, "", async (tx) => {
      const removed = await tx.deskAccess.deleteMany({ where: { tournamentId, userId } });
      if (removed.count === 0) throw new NotFoundException("Desk volunteer not found.");
      return {
        action: "desk-access.revoke",
        entityType: "user",
        entityId: userId,
        before: { access: true },
        after: { access: false },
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

  /** Deletes a venue and its pitches, unless a match is placed on one (decision 0014). */
  async deleteVenue(user: CurrentUser, tournamentId: string, venueId: string) {
    return this.change(user, tournamentId, "", async (tx) => {
      const before = await this.findVenue(tx, tournamentId, venueId);
      const placed = await tx.fixture.count({ where: { pitch: { venueId } } });
      if (placed > 0) {
        throw new ConflictException(
          `${placed} ${placed === 1 ? "match is" : "matches are"} placed at ${before.name}. Move them to another pitch first.`,
        );
      }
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
      const placed = await tx.fixture.count({ where: { pitchId } });
      if (placed > 0) {
        throw new ConflictException(
          `${placed} ${placed === 1 ? "match is" : "matches are"} placed on ${before.name}. Move them to another pitch first.`,
        );
      }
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

interface DetailsRow {
  id: string;
  name: string;
  startDate: Date;
  endDate: Date;
  timeZone: string;
}

/** The tournament's own details, as audited. */
function toDetails(row: DetailsRow) {
  return {
    id: row.id,
    name: row.name,
    startDate: toIsoDate(row.startDate),
    endDate: toIsoDate(row.endDate),
    timeZone: row.timeZone,
  };
}

function toSummary(row: DetailsRow, access: TournamentSummary["access"]): TournamentSummary {
  return { ...toDetails(row), access };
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
  poolShootOuts: boolean;
  shootOutWin: number;
  shootOutLoss: number;
  shootOutWinnerGoal: boolean;
  forfeitGoals: number;
  matchMinutes: number;
  minRestMinutes: number;
  cupSeeding: string[];
  plateSeeding: string[];
}): TournamentRulesValues {
  return {
    points: { win: row.pointsWin, draw: row.pointsDraw, loss: row.pointsLoss },
    // The database check allows only known tiebreakers.
    tiebreakers: row.tiebreakers as TournamentRulesValues["tiebreakers"],
    reapplyHeadToHead: row.reapplyHeadToHead,
    shootOuts: {
      enabled: row.poolShootOuts,
      win: row.shootOutWin,
      loss: row.shootOutLoss,
      winnerGoal: row.shootOutWinnerGoal,
    },
    forfeitGoals: row.forfeitGoals,
    seeding: { cup: pairs(row.cupSeeding), plate: pairs(row.plateSeeding) },
    schedule: { matchMinutes: row.matchMinutes, minRestMinutes: row.minRestMinutes },
  };
}

function toPublicInfo(row: Omit<PublicInfo, "theme"> & { theme: string }): PublicInfo {
  return {
    theme: themeSchema.catch(DEFAULT_THEME).parse(row.theme),
    heroImageUrl: row.heroImageUrl,
    heroVideoUrl: row.heroVideoUrl,
    about: row.about,
    keyDates: row.keyDates,
    contactName: row.contactName,
    contactEmail: row.contactEmail,
    showScorers: row.showScorers,
  };
}
