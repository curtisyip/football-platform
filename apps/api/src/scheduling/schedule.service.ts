import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { fixtureFeeders, pitchLabel, scheduleConflicts } from "@football/engine";
import type {
  CurrentUser,
  MatchPlacementInput,
  PlacementResult,
  ScheduleView,
  Warning,
} from "@football/schemas";
import { AuditService } from "../audit/audit.service.js";
import { fromZoned, toZoned } from "../common/zoned-time.js";
import { PrismaService } from "../database/prisma.service.js";
import type { Prisma } from "../generated/prisma/client.js";
import { standingsRules } from "../results/access.js";
import { tournamentFixtures } from "../results/tournament-fixtures.js";

type Db = Prisma.TransactionClient;

/**
 * The schedule (F1 to F4; decision 0014): placing matches on a pitch at a time. Kept
 * apart from fixtures and results (rule 4). Conflicts are warnings, never blocks (F3,
 * rule 6); a placement saved despite them records them in its audit entry.
 */
@Injectable()
export class ScheduleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async view(user: CurrentUser, tournamentId: string): Promise<ScheduleView> {
    return this.prisma.$transaction((tx) => buildView(tx, user, tournamentId));
  }

  /** Places a match, moves it, or takes it off the schedule (null). */
  async place(
    user: CurrentUser,
    tournamentId: string,
    fixtureId: string,
    input: MatchPlacementInput,
  ): Promise<PlacementResult> {
    return this.prisma.$transaction(async (tx) => {
      const fixture = await tx.fixture.findFirst({
        where: {
          id: fixtureId,
          ageGroup: { tournament: { id: tournamentId, organiserId: user.id } },
        },
        include: {
          ageGroup: { select: { name: true, tournament: true } },
          pitch: { select: { name: true } },
        },
      });
      if (!fixture) throw new NotFoundException("Match not found.");
      const t = fixture.ageGroup.tournament;
      const label = `${fixture.ageGroup.name} ${fixture.label}`;
      const before = fixture.startsAt
        ? { pitch: fixture.pitch?.name ?? null, ...toZoned(fixture.startsAt, t.timeZone) }
        : null;

      let after: { pitch: string; date: string; time: string } | null = null;
      if (input.placement === null) {
        await tx.fixture.update({
          where: { id: fixtureId },
          data: { pitchId: null, startsAt: null },
        });
      } else {
        const { pitchId, date, time } = input.placement;
        const pitch = await tx.pitch.findFirst({
          where: { id: pitchId, venue: { tournamentId } },
          select: { name: true },
        });
        if (!pitch) throw new BadRequestException("That pitch is not at this tournament.");
        await tx.fixture.update({
          where: { id: fixtureId },
          data: {
            pitchId,
            startsAt: fromZoned(date, time, t.timeZone),
            // The kick-off's day is the match day (decision 0014).
            matchDay: new Date(`${date}T00:00:00Z`),
          },
        });
        after = { pitch: pitch.name, date, time };
      }

      const schedule = await buildView(tx, user, tournamentId);
      const warnings: Warning[] = schedule.conflicts
        .filter((c) => c.fixtureIds.includes(fixtureId))
        .map((c) => ({ code: c.kind, message: c.message }));
      if (after) {
        const day = new Date(`${after.date}T00:00:00Z`);
        if (day < t.startDate || day > t.endDate) {
          warnings.push({
            code: "outside-tournament-dates",
            message: `${after.date} is outside the tournament's dates (${iso(t.startDate)} to ${iso(t.endDate)}).`,
          });
        }
      }
      await this.audit.record(tx, {
        actor: { userId: user.id },
        tournamentId,
        action: "fixture.place",
        entityType: "fixture",
        entityId: fixtureId,
        before: { match: label, placement: before },
        // Warnings the organiser went ahead despite (F3, rule 6).
        after: { match: label, placement: after, warnings: warnings.map((w) => w.message) },
      });
      return { schedule, warnings };
    });
  }
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Sat 16 Jan" for a calendar date. */
function dayName(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

async function buildView(db: Db, user: CurrentUser, tournamentId: string): Promise<ScheduleView> {
  const t = await db.tournament.findFirst({
    where: { id: tournamentId, organiserId: user.id },
    include: {
      venues: {
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        include: { pitches: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }] } },
      },
    },
  });
  if (!t) throw new NotFoundException("Tournament not found.");
  const { ageGroups, fixtures, states, codes } = await tournamentFixtures(
    db,
    tournamentId,
    standingsRules(t),
  );

  // Feeders by id: the structure names them by fixture code, within one age group.
  const idByCode = new Map(
    fixtures.map((f) => [`${f.ageGroupId}\u0000${codes.get(f.id) ?? ""}`, f.id]),
  );
  const feedersOf = new Map<string, string[]>();
  for (const [ageGroupId, state] of states) {
    if (!state.structure) continue;
    for (const [code, feeders] of fixtureFeeders(state.structure)) {
      const id = idByCode.get(`${ageGroupId}\u0000${code}`);
      if (!id) continue;
      feedersOf.set(
        id,
        feeders.flatMap((c) => idByCode.get(`${ageGroupId}\u0000${c}`) ?? []),
      );
    }
  }

  const rules = { matchMinutes: t.matchMinutes, minRestMinutes: t.minRestMinutes };
  const severalVenues = t.venues.length > 1;
  const conflicts = scheduleConflicts(
    fixtures.map((f) => ({
      id: f.id,
      label: `${f.ageGroupName} ${f.label}`,
      pitchId: f.placement?.pitchId ?? null,
      pitchName: f.placement
        ? pitchLabel(f.placement.venueName, f.placement.pitchName, severalVenues)
        : null,
      start: f.placement ? Date.parse(f.placement.startsAt) : null,
      teams: [f.home, f.away].flatMap((s) => (s.id ? [{ id: s.id, name: s.name }] : [])),
      feeders: feedersOf.get(f.id) ?? [],
    })),
    rules,
    (ms) => {
      const { date, time } = toZoned(new Date(ms), t.timeZone);
      // One-day events need no date in messages: "09:15"; otherwise "Sat 16 Jan 09:15".
      return date === iso(t.startDate) && date === iso(t.endDate)
        ? time
        : `${dayName(date)} ${time}`;
    },
  );

  const locked = new Set(ageGroups.map((a) => a.id));
  const shown = fixtures.filter((f) => locked.has(f.ageGroupId));
  return {
    tournament: {
      id: t.id,
      name: t.name,
      timeZone: t.timeZone,
      startDate: iso(t.startDate),
      endDate: iso(t.endDate),
      ...rules,
    },
    pitches: t.venues.flatMap((v) =>
      v.pitches.map((p) => ({ id: p.id, name: p.name, venueName: v.name })),
    ),
    ageGroups: ageGroups.map((a) => {
      const own = shown.filter((f) => f.ageGroupId === a.id);
      return {
        id: a.id,
        name: a.name,
        total: own.length,
        unplaced: own.filter((f) => f.placement === null).length,
      };
    }),
    fixtures: shown.map((f) => ({ ...f, feederIds: feedersOf.get(f.id) ?? [] })),
    conflicts,
  };
}
