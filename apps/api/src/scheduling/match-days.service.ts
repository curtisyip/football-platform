import { BadRequestException, ConflictException, Injectable } from "@nestjs/common";
import type { AgeGroupChangeResult, CurrentUser, MatchDayInput, Warning } from "@football/schemas";
import { AgeGroupsService } from "../age-groups/age-groups.service.js";

/**
 * Match days (decision 0012 §7): the day each match of a league is played. Kept apart from
 * fixtures and results (rule 4); times and pitches join it with scheduling (Phase 9). A
 * day outside the tournament's dates is a warning, never a block (rule 6).
 */
@Injectable()
export class MatchDaysService {
  constructor(private readonly ageGroups: AgeGroupsService) {}

  set(
    user: CurrentUser,
    tournamentId: string,
    ageGroupId: string,
    input: MatchDayInput,
  ): Promise<AgeGroupChangeResult> {
    return this.ageGroups.change(user, tournamentId, ageGroupId, "", async (tx, ageGroup) => {
      if (!ageGroup.drawLockedAt) {
        throw new ConflictException(`Lock the ${ageGroup.name} draw before giving match days.`);
      }
      const ids = [...new Set(input.fixtureIds)];
      const fixtures = await tx.fixture.findMany({
        where: { ageGroupId, id: { in: ids } },
        select: { id: true, label: true, matchDay: true },
        orderBy: { sequence: "asc" },
      });
      if (fixtures.length !== ids.length) {
        throw new BadRequestException(`Some of these matches are not in ${ageGroup.name}.`);
      }
      const date = input.date === null ? null : new Date(`${input.date}T00:00:00Z`);
      await tx.fixture.updateMany({ where: { id: { in: ids } }, data: { matchDay: date } });

      const warnings: Warning[] = [];
      const tournament = await tx.tournament.findUniqueOrThrow({
        where: { id: tournamentId },
        select: { startDate: true, endDate: true },
      });
      if (date && (date < tournament.startDate || date > tournament.endDate)) {
        warnings.push({
          code: "outside-tournament-dates",
          message: `${input.date} is outside the tournament's dates (${day(tournament.startDate)} to ${day(tournament.endDate)}).`,
        });
      }
      return {
        entries: [
          {
            action: "fixture.match-day",
            entityType: "age-group",
            entityId: ageGroupId,
            before: {
              fixtures: fixtures.map((f) => ({ label: f.label, matchDay: day(f.matchDay) })),
            },
            after: { matchDay: input.date, fixtures: fixtures.map((f) => f.label) },
          },
        ],
        warnings,
      };
    });
  }
}

const day = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
