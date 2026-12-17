import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { getFormat } from "@football/engine";
import type { AgeGroupDetails, CurrentUser, TournamentDetail } from "@football/schemas";
import type { Prisma } from "../generated/prisma/client.js";
import { TournamentsService } from "../tournaments/tournaments.service.js";

type Tx = Prisma.TransactionClient;
const FORMAT = "POOLS_4X4_CUP8_PLATE8";

/**
 * Age groups (B2, B4). Creating one also creates its pools from the format definition
 * in @football/engine (Pools A to D for the MVP format). Changes go through
 * TournamentsService.change, so ownership (A3) and auditing (L1) are always applied.
 */
@Injectable()
export class AgeGroupsService {
  constructor(private readonly tournaments: TournamentsService) {}

  add(user: CurrentUser, tournamentId: string, input: AgeGroupDetails): Promise<TournamentDetail> {
    return this.tournaments.change(user, tournamentId, duplicate(input.name), async (tx) => {
      const format = getFormat(FORMAT);
      const last = await tx.ageGroup.aggregate({
        where: { tournamentId },
        _max: { sortOrder: true },
      });
      const ageGroup = await tx.ageGroup.create({
        data: {
          tournamentId,
          ...input,
          format: FORMAT,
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
      const after = await tx.ageGroup.update({ where: { id: ageGroupId }, data: input });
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

function audited(a: { name: string; teamCap: number; format: string; standingsPublic: boolean }) {
  return { name: a.name, teamCap: a.teamCap, format: a.format, standingsPublic: a.standingsPublic };
}
