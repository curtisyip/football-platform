import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import {
  clubNameKey,
  findSameClubInPools,
  findSimilarClubs,
  getFormat,
  nextFreePosition,
  sameClubMessage,
} from "@football/engine";
import type {
  AgeGroupChangeResult,
  ClubListItem,
  CurrentUser,
  TeamDetails,
  Warning,
} from "@football/schemas";
import { readStructure } from "../draw/structure.js";
import { AgeGroupsService } from "../age-groups/age-groups.service.js";
import { AuditService, type AuditRecord } from "../audit/audit.service.js";
import { assertOrganiser } from "../auth/roles.js";
import { PrismaService } from "../database/prisma.service.js";
import type { Prisma } from "../generated/prisma/client.js";

type Tx = Prisma.TransactionClient;
type Entry = Omit<AuditRecord, "actor" | "tournamentId">;

/** The adult contact is personal data: audited as "changed", never by value (decision 0004 §7). */
const CONTACT_FIELDS = ["contactName", "contactEmail", "contactPhone"] as const;
/** Two placements into the same draw position at once: the database refuses the second. */
const PLACEMENT_CLASH = "That pool changed while you were saving. Reload and try again.";

/**
 * Teams and clubs (C2, C3, C5). A team's club is given by name: an exact key match reuses
 * the organiser's club, otherwise a new club is created, with a warning if its name looks
 * like an existing one. Warnings never block (rule 6).
 */
@Injectable()
export class TeamsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ageGroups: AgeGroupsService,
    private readonly audit: AuditService,
  ) {}

  async listClubs(user: CurrentUser): Promise<ClubListItem[]> {
    const clubs = await this.prisma.club.findMany({
      where: { organiserId: user.id },
      orderBy: { name: "asc" },
      include: { _count: { select: { teamEntries: { where: { status: "CONFIRMED" } } } } },
    });
    return clubs.map((c) => ({
      id: c.id,
      name: c.name,
      teamCount: c._count.teamEntries,
      logoUrl: c.logoUrl,
    }));
  }

  /**
   * Sets or clears a club's logo link (J12; decision 0019). Audited once for each of the
   * organiser's tournaments the club has teams in, so those public sites refresh and show
   * the change as their "last updated"; once with no tournament if it has none.
   */
  async setClubLogo(
    user: CurrentUser,
    clubId: string,
    logoUrl: string | null,
  ): Promise<ClubListItem[]> {
    assertOrganiser(user);
    await this.prisma.$transaction(async (tx) => {
      const club = await tx.club.findFirst({ where: { id: clubId, organiserId: user.id } });
      if (!club) throw new NotFoundException("Club not found.");
      if (club.logoUrl === logoUrl) return;
      await tx.club.update({ where: { id: clubId }, data: { logoUrl } });
      const tournaments = await tx.ageGroup.findMany({
        where: { teamEntries: { some: { clubId } } },
        distinct: ["tournamentId"],
        select: { tournamentId: true },
      });
      const ids = tournaments.length > 0 ? tournaments.map((t) => t.tournamentId) : [undefined];
      for (const tournamentId of ids) {
        await this.audit.record(tx, {
          actor: { userId: user.id },
          ...(tournamentId ? { tournamentId } : {}),
          action: "club.logo",
          entityType: "club",
          entityId: clubId,
          before: { name: club.name, logoUrl: club.logoUrl },
          after: { name: club.name, logoUrl },
        });
      }
    });
    return this.listClubs(user);
  }

  add(
    user: CurrentUser,
    tournamentId: string,
    ageGroupId: string,
    input: TeamDetails,
  ): Promise<AgeGroupChangeResult> {
    return this.ageGroups.change(
      user,
      tournamentId,
      ageGroupId,
      duplicate(input.name),
      async (tx, ageGroup) => {
        if (ageGroup.drawLockedAt) {
          throw new ConflictException(
            `The ${ageGroup.name} draw is locked, so teams cannot be added.`,
          );
        }
        const confirmed = await tx.teamEntry.count({ where: { ageGroupId, status: "CONFIRMED" } });
        if (confirmed >= ageGroup.teamCap) {
          throw new ConflictException(
            `${ageGroup.name} is full (${confirmed} of ${ageGroup.teamCap} teams).`,
          );
        }
        const club = await resolveClub(tx, user.id, input.clubName);
        const { clubName: _, ...fields } = input;
        const team = await tx.teamEntry.create({
          data: { ageGroupId, clubId: club.id, ...fields },
        });
        return {
          entries: [
            ...club.entries,
            {
              action: "team.create",
              entityType: "team",
              entityId: team.id,
              after: snapshot(team, club.name),
              personalFields: CONTACT_FIELDS,
            },
          ],
          warnings: [...club.warnings, ...(await seedWarnings(tx, ageGroupId, team.id, team.seed))],
        };
      },
    );
  }

  update(
    user: CurrentUser,
    tournamentId: string,
    ageGroupId: string,
    teamId: string,
    input: TeamDetails,
  ): Promise<AgeGroupChangeResult> {
    return this.ageGroups.change(
      user,
      tournamentId,
      ageGroupId,
      duplicate(input.name),
      async (tx) => {
        const before = await findTeam(tx, ageGroupId, teamId);
        const club = await resolveClub(tx, user.id, input.clubName);
        const { clubName: _, ...fields } = input;
        const after = await tx.teamEntry.update({
          where: { id: teamId },
          data: { clubId: club.id, ...fields },
        });
        return {
          entries: [
            ...club.entries,
            {
              action: "team.update",
              entityType: "team",
              entityId: teamId,
              before: snapshot(before, before.club.name),
              after: snapshot(after, club.name),
              personalFields: CONTACT_FIELDS,
            },
          ],
          warnings: [...club.warnings, ...(await seedWarnings(tx, ageGroupId, teamId, after.seed))],
        };
      },
    );
  }

  /**
   * Withdraws a team (C2). Before the draw is locked it also leaves its pool, so the place
   * can be filled. (After lock, from Phase 2, its fixtures stay and are flagged: domain rule 11.)
   */
  withdraw(
    user: CurrentUser,
    tournamentId: string,
    ageGroupId: string,
    teamId: string,
  ): Promise<AgeGroupChangeResult> {
    return this.ageGroups.change(user, tournamentId, ageGroupId, "", async (tx, ageGroup) => {
      const before = await findTeam(tx, ageGroupId, teamId);
      if (before.status === "WITHDRAWN")
        throw new ConflictException(`${before.name} is already withdrawn.`);
      // After lock the team keeps its pool place and fixtures, flagged (decision 0005 §5).
      const locked = ageGroup.drawLockedAt !== null;
      if (!locked) await tx.poolPlacement.deleteMany({ where: { teamEntryId: teamId } });
      await tx.teamEntry.update({
        where: { id: teamId },
        data: { status: "WITHDRAWN", withdrawnAt: new Date() },
      });
      const placementBefore = {
        poolId: before.placement?.poolId ?? null,
        position: before.placement?.position ?? null,
      };
      const fixtures = locked
        ? await tx.fixture.count({
            where: { OR: [{ homeTeamId: teamId }, { awayTeamId: teamId }] },
          })
        : 0;
      return {
        entries: [
          {
            action: "team.withdraw",
            entityType: "team",
            entityId: teamId,
            before: { status: before.status, ...placementBefore },
            after: {
              status: "WITHDRAWN",
              ...(locked ? placementBefore : { poolId: null, position: null }),
            },
          },
        ],
        warnings: locked
          ? [
              {
                code: "withdrawn-after-lock" as const,
                message: `${before.name} keeps its ${fixtures} fixtures, flagged, because the draw is locked. Decide what happens to them.`,
              },
            ]
          : [],
      };
    });
  }

  /**
   * Puts a team in a pool at the lowest free draw position, moves it, or takes it out with
   * poolId null (D3, D6). A full pool is refused; a second team from the same club in a
   * pool is only a warning (rule 6).
   */
  place(
    user: CurrentUser,
    tournamentId: string,
    ageGroupId: string,
    teamId: string,
    poolId: string | null,
  ): Promise<AgeGroupChangeResult> {
    return this.ageGroups.change(
      user,
      tournamentId,
      ageGroupId,
      PLACEMENT_CLASH,
      async (tx, ag) => {
        if (ag.drawLockedAt) {
          throw new ConflictException(
            `The ${ag.name} draw is locked. Swap two teams between pools instead.`,
          );
        }
        const team = await findTeam(tx, ageGroupId, teamId);
        const ageGroup = await tx.ageGroup.findUniqueOrThrow({
          where: { id: ageGroupId },
          include: { pools: true },
        });
        const poolName = (id: string | null | undefined) =>
          ageGroup.pools.find((p) => p.id === id)?.name ?? null;
        const before = {
          poolId: team.placement?.poolId ?? null,
          poolName: poolName(team.placement?.poolId),
          position: team.placement?.position ?? null,
        };
        if (before.poolId === poolId) return { entries: [] };

        let position: number | null = null;
        if (poolId === null) {
          await tx.poolPlacement.delete({ where: { teamEntryId: teamId } });
        } else {
          if (team.status !== "CONFIRMED") {
            throw new ConflictException(
              `${team.name} is withdrawn, so it cannot be placed in a pool.`,
            );
          }
          const target = ageGroup.pools.find((p) => p.id === poolId);
          if (!target) throw new NotFoundException("Pool not found.");
          const taken = await tx.poolPlacement.findMany({
            where: { poolId },
            select: { position: true },
          });
          // The organiser's own groups hold their set size; a format's pools its maximum.
          const custom = ageGroup.customStructure
            ? readStructure(ageGroup.structure).stages[0]?.groups.find(
                (g) => g.code === target.name,
              )
            : undefined;
          position = nextFreePosition(
            taken.map((t) => t.position),
            custom?.size ?? getFormat(ageGroup.format).poolSize.max,
          );
          if (position === null) {
            throw new ConflictException(
              `${custom?.name ?? `Pool ${target.name}`} is full. Move a team out of it first.`,
            );
          }
          await tx.poolPlacement.upsert({
            where: { teamEntryId: teamId },
            create: { teamEntryId: teamId, ageGroupId, poolId, position },
            update: { poolId, position },
          });
        }

        const placed = await tx.teamEntry.findMany({
          where: { ageGroupId, status: "CONFIRMED" },
          include: { club: true, placement: true },
        });
        const targetName = poolName(poolId);
        const warnings = findSameClubInPools(
          placed.map((t) => ({
            teamName: t.name,
            clubId: t.clubId,
            clubName: t.club.name,
            poolName: poolName(t.placement?.poolId),
          })),
        )
          .filter((group) => group.poolName === targetName)
          .map((group) => ({
            code: "same-club-in-pool" as const,
            message: sameClubMessage(group),
          }));

        return {
          entries: [
            {
              action: "pool-placement.move",
              entityType: "team",
              entityId: teamId,
              before,
              after: { poolId, poolName: targetName, position },
            },
          ],
          warnings,
        };
      },
    );
  }

  /** Undoes a withdrawal, if the age group has room. The team is not put back in a pool. */
  reinstate(
    user: CurrentUser,
    tournamentId: string,
    ageGroupId: string,
    teamId: string,
  ): Promise<AgeGroupChangeResult> {
    return this.ageGroups.change(user, tournamentId, ageGroupId, "", async (tx, ageGroup) => {
      const before = await findTeam(tx, ageGroupId, teamId);
      if (before.status === "CONFIRMED")
        throw new ConflictException(`${before.name} is not withdrawn.`);
      // After lock only a team that kept its pool place (and fixtures) can return.
      if (ageGroup.drawLockedAt && !before.placement) {
        throw new ConflictException(
          `${before.name} has no place in the locked ${ageGroup.name} draw. Unlock the draw to bring it back.`,
        );
      }
      const confirmed = await tx.teamEntry.count({ where: { ageGroupId, status: "CONFIRMED" } });
      if (confirmed >= ageGroup.teamCap) {
        throw new ConflictException(
          `${ageGroup.name} is full (${confirmed} of ${ageGroup.teamCap} teams).`,
        );
      }
      await tx.teamEntry.update({
        where: { id: teamId },
        data: { status: "CONFIRMED", withdrawnAt: null },
      });
      return {
        entries: [
          {
            action: "team.reinstate",
            entityType: "team",
            entityId: teamId,
            before: { status: "WITHDRAWN" },
            after: { status: "CONFIRMED" },
          },
        ],
        warnings: await seedWarnings(tx, ageGroupId, teamId, before.seed),
      };
    });
  }
}

async function findTeam(tx: Tx, ageGroupId: string, teamId: string) {
  const team = await tx.teamEntry.findFirst({
    where: { id: teamId, ageGroupId },
    include: { club: true, placement: true },
  });
  if (!team) throw new NotFoundException("Team not found.");
  return team;
}

/**
 * Finds the organiser's club by name key, or creates it. A new club whose name looks
 * like an existing one comes with a warning (C3).
 */
async function resolveClub(
  tx: Tx,
  organiserId: string,
  clubName: string,
): Promise<{ id: string; name: string; entries: Entry[]; warnings: Warning[] }> {
  const nameKey = clubNameKey(clubName);
  const existing = await tx.club.findUnique({
    where: { organiserId_nameKey: { organiserId, nameKey } },
  });
  if (existing) return { id: existing.id, name: existing.name, entries: [], warnings: [] };

  const others = await tx.club.findMany({ where: { organiserId }, select: { name: true } });
  // Insert unless another save created the same club a moment ago; then use that one.
  const inserted = await tx.club.createMany({
    data: [{ organiserId, name: clubName, nameKey }],
    skipDuplicates: true,
  });
  const club = await tx.club.findUniqueOrThrow({
    where: { organiserId_nameKey: { organiserId, nameKey } },
  });
  if (inserted.count === 0) return { id: club.id, name: club.name, entries: [], warnings: [] };
  const similar = findSimilarClubs(clubName, others);
  return {
    id: club.id,
    name: club.name,
    entries: [
      { action: "club.create", entityType: "club", entityId: club.id, after: { name: club.name } },
    ],
    warnings: similar.map((other) => ({
      code: "similar-club" as const,
      message: `New club "${club.name}" looks like existing club "${other.name}". If they are the same club, edit the team to use "${other.name}".`,
    })),
  };
}

async function seedWarnings(
  tx: Tx,
  ageGroupId: string,
  teamId: string,
  seed: number | null,
): Promise<Warning[]> {
  if (seed === null) return [];
  const clash = await tx.teamEntry.findMany({
    where: { ageGroupId, seed, status: "CONFIRMED", id: { not: teamId } },
    select: { name: true },
  });
  return clash.map((other) => ({
    code: "duplicate-seed" as const,
    message: `Seed ${seed} is also given to ${other.name}.`,
  }));
}

function duplicate(name: string): string {
  return `A team named "${name}" is already in this age group.`;
}

function snapshot(
  team: {
    name: string;
    clubId: string;
    status: string;
    seed: number | null;
    contactName: string | null;
    contactEmail: string | null;
    contactPhone: string | null;
  },
  clubName: string,
) {
  return {
    name: team.name,
    clubId: team.clubId,
    clubName,
    status: team.status,
    seed: team.seed,
    contactName: team.contactName,
    contactEmail: team.contactEmail,
    contactPhone: team.contactPhone,
  };
}
