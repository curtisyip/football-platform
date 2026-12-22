import { BadRequestException, ConflictException, Injectable } from "@nestjs/common";
import { getFormat, structureProblems, type CompetitionStructure } from "@football/engine";
import type { AgeGroupChangeResult, CurrentUser } from "@football/schemas";
import { AgeGroupsService } from "../age-groups/age-groups.service.js";
import { Prisma } from "../generated/prisma/client.js";

type Tx = Prisma.TransactionClient;

/**
 * The organiser's own structure for an age group (B2; decision 0012 §6): stages of groups
 * and matches, set before the draw is locked. The first stage's groups are the pools the
 * draw fills, so the age group's pools follow them.
 */
@Injectable()
export class StructureService {
  constructor(private readonly ageGroups: AgeGroupsService) {}

  set(
    user: CurrentUser,
    tournamentId: string,
    ageGroupId: string,
    structure: CompetitionStructure,
  ): Promise<AgeGroupChangeResult> {
    return this.ageGroups.change(user, tournamentId, ageGroupId, "", async (tx, ageGroup) => {
      assertUnlocked(ageGroup);
      const problems = [...structureProblems(structure), ...firstStageProblems(structure)];
      if (problems.length > 0) throw new BadRequestException(problems.join(" "));
      const before = await summary(tx, ageGroupId);
      const groups = structure.stages[0]?.groups ?? [];
      await syncPools(
        tx,
        ageGroupId,
        groups.map((g) => ({ code: g.code, name: g.name })),
      );
      await tx.ageGroup.update({
        where: { id: ageGroupId },
        data: {
          structure: structure as unknown as Prisma.InputJsonValue,
          customStructure: true,
        },
      });
      return {
        entries: [
          {
            action: "age-group.structure",
            entityType: "age-group",
            entityId: ageGroupId,
            before,
            after: describe(structure),
          },
        ],
      };
    });
  }

  /** Back to the age group's format: its pools, and its structure made at lock. */
  clear(
    user: CurrentUser,
    tournamentId: string,
    ageGroupId: string,
  ): Promise<AgeGroupChangeResult> {
    return this.ageGroups.change(user, tournamentId, ageGroupId, "", async (tx, ageGroup) => {
      assertUnlocked(ageGroup);
      const before = await summary(tx, ageGroupId);
      await syncPools(
        tx,
        ageGroupId,
        getFormat(ageGroup.format).poolNames.map((p) => ({ code: p, name: `Pool ${p}` })),
      );
      await tx.ageGroup.update({
        where: { id: ageGroupId },
        data: { structure: Prisma.DbNull, customStructure: false },
      });
      return {
        entries: [
          {
            action: "age-group.structure",
            entityType: "age-group",
            entityId: ageGroupId,
            before,
            after: { custom: false, format: ageGroup.format },
          },
        ],
      };
    });
  }
}

function assertUnlocked(ageGroup: { name: string; drawLockedAt: Date | null }) {
  if (ageGroup.drawLockedAt) {
    throw new ConflictException(
      `Unlock the ${ageGroup.name} draw before changing how it is played.`,
    );
  }
}

/** The draw places teams into the first stage's groups, and only those. */
function firstStageProblems(structure: CompetitionStructure): string[] {
  return (structure.stages[0]?.groups ?? [])
    .filter((g) => g.slots.some((s) => s.kind !== "draw"))
    .map((g) => `${g.name} is in the first stage, so the draw fills every place in it.`);
}

/** Makes the age group's pools the given groups: adds, reorders, and removes empty ones. */
async function syncPools(
  tx: Tx,
  ageGroupId: string,
  groups: readonly { code: string; name: string }[],
) {
  const pools = await tx.pool.findMany({
    where: { ageGroupId },
    include: { _count: { select: { placements: true } } },
  });
  const wanted = new Set(groups.map((g) => g.code));
  for (const pool of pools.filter((p) => !wanted.has(p.name))) {
    if (pool._count.placements > 0) {
      throw new ConflictException(
        `Pool ${pool.name} still has teams. Move them to another group before removing it.`,
      );
    }
    await tx.pool.delete({ where: { id: pool.id } });
  }
  for (const [sortOrder, g] of groups.entries()) {
    const existing = pools.find((p) => p.name === g.code);
    if (existing) await tx.pool.update({ where: { id: existing.id }, data: { sortOrder } });
    else await tx.pool.create({ data: { ageGroupId, name: g.code, sortOrder } });
  }
}

function describe(structure: CompetitionStructure) {
  return {
    custom: true,
    stages: structure.stages.map((s) => ({
      name: s.name,
      groups: s.groups.map((g) => `${g.name} (${g.size})`),
      matches: s.matches.map((m) => m.label),
    })),
    placings: structure.placings.length,
  };
}

async function summary(tx: Tx, ageGroupId: string) {
  const row = await tx.ageGroup.findUniqueOrThrow({
    where: { id: ageGroupId },
    select: { customStructure: true, structure: true, format: true },
  });
  if (!row.customStructure || row.structure === null) return { custom: false, format: row.format };
  return describe(row.structure as unknown as CompetitionStructure);
}
