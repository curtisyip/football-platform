import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { getFormat, matchDaySlots, type CompetitionStructure } from "@football/engine";
import {
  competitionStructureSchema,
  type AgeGroupChangeResult,
  type MatchDaySlot,
  type AgeGroupDetail,
  type AgeGroupCreate,
  type AgeGroupDetails,
  type CurrentUser,
  type TournamentDetail,
  type Warning,
} from "@football/schemas";
import { AuditService, type AuditRecord } from "../audit/audit.service.js";
import { fromIsoDate, isUniqueViolation, toIsoDate } from "../common/prisma-errors.js";
import { structureOf, templateStructure } from "../draw/structure.js";
import { PrismaService } from "../database/prisma.service.js";
import type { Prisma } from "../generated/prisma/client.js";
import { TournamentsService } from "../tournaments/tournaments.service.js";

type Tx = Prisma.TransactionClient;

/**
 * Age groups (B2, B4). Creating one also creates its pools from the format definition
 * in @football/engine (Pools A to D for the MVP format). Changes go through
 * TournamentsService.change, so ownership (A3) and auditing (L1) are always applied.
 */
@Injectable()
export class AgeGroupsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly tournaments: TournamentsService,
  ) {}

  /** One age group with its pools and teams, if the user owns its tournament (A3). */
  async getDetail(
    user: CurrentUser,
    tournamentId: string,
    ageGroupId: string,
  ): Promise<AgeGroupDetail> {
    const row = await this.prisma.ageGroup.findFirst({
      where: { id: ageGroupId, tournament: { id: tournamentId, organiserId: user.id } },
      include: {
        tournament: { select: { id: true, name: true, cupSeeding: true, plateSeeding: true } },
        pools: {
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
          include: { placements: { include: { teamEntry: { select: { status: true } } } } },
        },
        teamEntries: { orderBy: { name: "asc" }, include: { club: true, placement: true } },
        fixtures: {
          orderBy: { sequence: "asc" },
          include: {
            homeTeam: { select: { id: true, name: true, status: true } },
            awayTeam: { select: { id: true, name: true, status: true } },
          },
        },
      },
    });
    if (!row) throw new NotFoundException("Age group not found.");
    // Before lock only confirmed teams count towards a pool's size (as the draw does), and
    // a pool still filling is shown at the format's smallest size.
    const smallest = getFormat(row.format).poolSize.min;
    const poolSizes = new Map(
      row.pools.map((p) => {
        const placed = p.placements.filter(
          (x) => row.drawLockedAt || x.teamEntry.status === "CONFIRMED",
        ).length;
        return [p.name, row.drawLockedAt ? placed : Math.max(placed, smallest)];
      }),
    );
    const bracket = row.fixtures.filter((f) => f.stage !== "POOL");
    const structure =
      structureOf({
        format: row.format,
        structure: row.structure,
        drawLockedAt: row.drawLockedAt,
        poolSizes,
        matches: bracket,
      }) ?? templateStructure(row.format, row.tournament, poolSizes);
    return {
      id: row.id,
      name: row.name,
      teamCap: row.teamCap,
      format: row.format,
      standingsPublic: row.standingsPublic,
      tournament: { id: row.tournament.id, name: row.tournament.name },
      // A plain copy of the engine's read-only structure, in the shape the app reads.
      structure: competitionStructureSchema.parse(structure),
      customStructure: row.customStructure,
      matchDays: row.drawLockedAt ? matchDaysOf(structure, row.fixtures) : [],
      drawLockedAt: row.drawLockedAt?.toISOString() ?? null,
      pools: row.pools.map((p) => ({ id: p.id, name: p.name })),
      teams: row.teamEntries.map((t) => ({
        id: t.id,
        name: t.name,
        club: { id: t.club.id, name: t.club.name },
        status: t.status,
        seed: t.seed,
        contactName: t.contactName,
        contactEmail: t.contactEmail,
        contactPhone: t.contactPhone,
        poolId: t.placement?.poolId ?? null,
        position: t.placement?.position ?? null,
      })),
      fixtures: row.fixtures.flatMap((f) => {
        // Pool fixtures always have both teams and a pool (database check).
        if (!f.homeTeam || !f.awayTeam || !f.poolId) return [];
        const withdrawn = f.homeTeam.status === "WITHDRAWN" || f.awayTeam.status === "WITHDRAWN";
        return [
          {
            id: f.id,
            stage: "POOL" as const,
            poolId: f.poolId,
            round: f.round,
            sequence: f.sequence,
            label: f.label,
            home: { id: f.homeTeam.id, name: f.homeTeam.name },
            away: { id: f.awayTeam.id, name: f.awayTeam.name },
            flags: withdrawn ? (["withdrawn-team"] as const).slice() : [],
          },
        ];
      }),
    };
  }

  /**
   * Runs a change inside one age group (teams, pool placements) in one transaction: checks
   * ownership, applies the change, writes its audit entries, and returns the updated age
   * group with any warnings. A unique-constraint violation becomes 409 with `duplicateMessage`.
   */
  async change(
    user: CurrentUser,
    tournamentId: string,
    ageGroupId: string,
    duplicateMessage: string,
    apply: (
      tx: Tx,
      ageGroup: {
        id: string;
        name: string;
        teamCap: number;
        format: string;
        drawLockedAt: Date | null;
      },
    ) => Promise<{ entries: Omit<AuditRecord, "actor" | "tournamentId">[]; warnings?: Warning[] }>,
  ): Promise<AgeGroupChangeResult> {
    let warnings: Warning[] = [];
    try {
      await this.prisma.$transaction(async (tx) => {
        const ageGroup = await tx.ageGroup.findFirst({
          where: { id: ageGroupId, tournament: { id: tournamentId, organiserId: user.id } },
          select: { id: true, name: true, teamCap: true, format: true, drawLockedAt: true },
        });
        if (!ageGroup) throw new NotFoundException("Age group not found.");
        const result = await apply(tx, ageGroup);
        for (const entry of result.entries) {
          await this.audit.record(tx, { actor: { userId: user.id }, tournamentId, ...entry });
        }
        warnings = result.warnings ?? [];
      });
    } catch (error) {
      if (duplicateMessage && isUniqueViolation(error))
        throw new ConflictException(duplicateMessage);
      throw error;
    }
    return { ageGroup: await this.getDetail(user, tournamentId, ageGroupId), warnings };
  }

  /** Adds an age group in the format chosen (B2; decision 0011), with its empty pools. */
  add(user: CurrentUser, tournamentId: string, input: AgeGroupCreate): Promise<TournamentDetail> {
    return this.tournaments.change(user, tournamentId, duplicate(input.name), async (tx) => {
      const format = getFormat(input.format);
      const last = await tx.ageGroup.aggregate({
        where: { tournamentId },
        _max: { sortOrder: true },
      });
      const ageGroup = await tx.ageGroup.create({
        data: {
          tournamentId,
          ...toRow(input),
          sortOrder: (last._max.sortOrder ?? -1) + 1,
          pools: {
            create: format.poolNames.map((name, index) => ({ name, sortOrder: index })),
          },
        },
      });
      return {
        action: "age-group.create",
        entityType: "age-group",
        entityId: ageGroup.id,
        after: { ...audited(ageGroup), pools: [...format.poolNames] },
      };
    });
  }

  update(
    user: CurrentUser,
    tournamentId: string,
    ageGroupId: string,
    input: AgeGroupDetails,
  ): Promise<TournamentDetail> {
    return this.tournaments.change(user, tournamentId, duplicate(input.name), async (tx) => {
      const before = await findAgeGroup(tx, tournamentId, ageGroupId);
      const teams = await confirmedTeams(tx, ageGroupId);
      if (input.teamCap < teams) {
        throw new ConflictException(
          `This age group already has ${teams} teams, so the cap cannot be below ${teams}.`,
        );
      }
      const after = await tx.ageGroup.update({ where: { id: ageGroupId }, data: toRow(input) });
      return {
        action: "age-group.update",
        entityType: "age-group",
        entityId: ageGroupId,
        before: audited(before),
        after: audited(after),
      };
    });
  }

  /** Only an age group with no teams can be deleted; its empty pools go with it. */
  delete(user: CurrentUser, tournamentId: string, ageGroupId: string): Promise<TournamentDetail> {
    return this.tournaments.change(user, tournamentId, "", async (tx) => {
      const before = await findAgeGroup(tx, tournamentId, ageGroupId);
      if ((await tx.teamEntry.count({ where: { ageGroupId } })) > 0) {
        throw new ConflictException("This age group has teams, so it cannot be deleted.");
      }
      await tx.ageGroup.delete({ where: { id: ageGroupId } });
      return {
        action: "age-group.delete",
        entityType: "age-group",
        entityId: ageGroupId,
        before: audited(before),
      };
    });
  }
}

async function findAgeGroup(tx: Tx, tournamentId: string, ageGroupId: string) {
  const ageGroup = await tx.ageGroup.findFirst({ where: { id: ageGroupId, tournamentId } });
  if (!ageGroup) throw new NotFoundException("Age group not found.");
  return ageGroup;
}

function confirmedTeams(tx: Tx, ageGroupId: string): Promise<number> {
  return tx.teamEntry.count({ where: { ageGroupId, status: "CONFIRMED" } });
}

function duplicate(name: string): string {
  return `An age group named "${name}" already exists.`;
}

function toRow<T extends AgeGroupDetails>(input: T) {
  return {
    ...input,
    bornOnOrAfter: input.bornOnOrAfter ? fromIsoDate(input.bornOnOrAfter) : null,
  };
}

function audited(a: {
  name: string;
  teamCap: number;
  format: string;
  standingsPublic: boolean;
  bornOnOrAfter: Date | null;
}) {
  return {
    name: a.name,
    teamCap: a.teamCap,
    format: a.format,
    standingsPublic: a.standingsPublic,
    bornOnOrAfter: a.bornOnOrAfter ? toIsoDate(a.bornOnOrAfter) : null,
  };
}

/** The rounds and matches to date together, with the day their fixtures share (decision 0012 §7). */
function matchDaysOf(
  structure: CompetitionStructure,
  fixtures: readonly { id: string; code: string; matchDay: Date | null }[],
): MatchDaySlot[] {
  const byCode = new Map(fixtures.map((f) => [f.code, f]));
  return matchDaySlots(structure).flatMap((slot) => {
    const rows = slot.codes.flatMap((c) => byCode.get(c) ?? []);
    if (rows.length === 0) return [];
    const days = new Set(rows.map((f) => f.matchDay?.toISOString().slice(0, 10) ?? null));
    const [only] = days;
    return [
      {
        key: slot.key,
        stage: slot.stage,
        label: slot.label,
        fixtureIds: rows.map((f) => f.id),
        date: days.size === 1 ? (only ?? null) : null,
        mixed: days.size > 1,
      },
    ];
  });
}
