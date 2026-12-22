import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { fixtureFeeders, pitchLabel, planBulk, scheduleConflicts } from "@football/engine";
import type {
  BulkApply,
  BulkInput,
  BulkPreview,
  CurrentUser,
  MatchPlacementInput,
  PlacementResult,
  ScheduleView,
  Warning,
} from "@football/schemas";
import { createHash } from "node:crypto";
import { AuditService } from "../audit/audit.service.js";
import { fromZoned, toZoned } from "../common/zoned-time.js";
import { PrismaService } from "../database/prisma.service.js";
import type { Prisma } from "../generated/prisma/client.js";
import { standingsRules } from "../results/access.js";
import { tournamentFixtures } from "../results/tournament-fixtures.js";
import { publishNotice } from "./notices.service.js";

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
        include: FIXTURE_INCLUDE,
      });
      if (!fixture) throw new NotFoundException("Match not found.");
      if (fixture.state === "CANCELLED" && input.placement !== null) {
        throw new ConflictException("This match is cancelled. Reinstate it before placing it.");
      }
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
        const startsAt = fromZoned(date, time, t.timeZone);
        // Moving a placed or postponed match is a reschedule (I1): record old and new.
        const moved =
          fixture.startsAt !== null &&
          (fixture.startsAt.getTime() !== startsAt.getTime() || fixture.pitchId !== pitchId);
        if (moved || fixture.state === "POSTPONED") {
          const was = fixture.startsAt
            ? { at: fixture.startsAt, pitch: fixture.pitch?.name ?? null }
            : await lastSlot(tx, fixtureId);
          await tx.matchChange.create({
            data: {
              fixtureId,
              kind: "RESCHEDULE",
              beforeStartsAt: was?.at ?? null,
              beforePitchName: was?.pitch ?? null,
              afterStartsAt: startsAt,
              afterPitchName: pitch.name,
              changedById: user.id,
            },
          });
        }
        await tx.fixture.update({
          where: { id: fixtureId },
          data: {
            state: "SCHEDULED",
            pitchId,
            startsAt,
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
      if (input.notice) {
        await publishNotice(tx, this.audit, user, tournamentId, fixtureId, input.notice);
        return { schedule: await buildView(tx, user, tournamentId), warnings };
      }
      return { schedule, warnings };
    });
  }

  /** What a bulk change would do (I7): it is run, then rolled back. */
  async bulkPreview(
    user: CurrentUser,
    tournamentId: string,
    change: BulkInput,
  ): Promise<BulkPreview> {
    try {
      await this.prisma.$transaction(async (tx) => {
        const { preview } = await runBulk(tx, this.audit, user, tournamentId, change, null);
        throw new PreviewOnly(preview);
      });
    } catch (e) {
      if (e instanceof PreviewOnly) return e.preview;
      throw e;
    }
    throw new Error("unreachable");
  }

  /** Applies a previewed bulk change as one logged change with one notice (I8). */
  async bulkApply(
    user: CurrentUser,
    tournamentId: string,
    input: BulkApply,
  ): Promise<PlacementResult> {
    return this.prisma.$transaction(async (tx) => {
      const { preview, schedule } = await runBulk(
        tx,
        this.audit,
        user,
        tournamentId,
        input.change,
        { token: input.token, notice: input.notice },
      );
      return {
        schedule,
        warnings: preview.conflicts.map((c) => ({ code: c.kind, message: c.message })),
      };
    });
  }

  /**
   * Postpone (no new time yet), cancel, or reinstate a match (I1, I5; decision 0015).
   * Postponing or cancelling takes it off the schedule and records the slot it had; a
   * match with a result cannot be postponed or cancelled. A cancelled knockout is decided
   * by recording a forfeit or walkover at the desk; until then it is flagged.
   */
  async changeState(
    user: CurrentUser,
    tournamentId: string,
    fixtureId: string,
    kind: "POSTPONE" | "CANCEL" | "REINSTATE",
    notice?: string,
  ): Promise<PlacementResult> {
    return this.prisma.$transaction(async (tx) => {
      const fixture = await tx.fixture.findFirst({
        where: {
          id: fixtureId,
          ageGroup: { tournament: { id: tournamentId, organiserId: user.id } },
        },
        include: { ...FIXTURE_INCLUDE, result: { select: { id: true } } },
      });
      if (!fixture) throw new NotFoundException("Match not found.");
      const label = `${fixture.ageGroup.name} ${fixture.label}`;
      const target =
        kind === "POSTPONE" ? "POSTPONED" : kind === "CANCEL" ? "CANCELLED" : "SCHEDULED";
      if (kind === "REINSTATE" && fixture.state === "SCHEDULED") {
        throw new ConflictException(`${label} is not postponed or cancelled.`);
      }
      if (kind !== "REINSTATE") {
        if (fixture.state === target) {
          throw new ConflictException(`${label} is already ${target.toLowerCase()}.`);
        }
        if (fixture.result) {
          throw new ConflictException(
            `${label} has a result. Clear it at the desk before ${kind === "POSTPONE" ? "postponing" : "cancelling"} the match.`,
          );
        }
      }
      const t = fixture.ageGroup.tournament;
      await tx.matchChange.create({
        data: {
          fixtureId,
          kind,
          beforeStartsAt: fixture.startsAt,
          beforePitchName: fixture.pitch?.name ?? null,
          changedById: user.id,
        },
      });
      await tx.fixture.update({
        where: { id: fixtureId },
        data:
          kind === "REINSTATE"
            ? { state: "SCHEDULED" }
            : { state: target, pitchId: null, startsAt: null, startedAt: null },
      });
      await this.audit.record(tx, {
        actor: { userId: user.id },
        tournamentId,
        action: `fixture.${kind.toLowerCase()}`,
        entityType: "fixture",
        entityId: fixtureId,
        before: {
          match: label,
          state: fixture.state,
          placement: fixture.startsAt
            ? { pitch: fixture.pitch?.name ?? null, ...toZoned(fixture.startsAt, t.timeZone) }
            : null,
        },
        after: { match: label, state: target },
      });
      if (notice) await publishNotice(tx, this.audit, user, tournamentId, fixtureId, notice);
      return { schedule: await buildView(tx, user, tournamentId), warnings: [] };
    });
  }
}

/** Thrown to roll back a previewed bulk change: the preview is the change, undone. */
class PreviewOnly extends Error {
  constructor(readonly preview: BulkPreview) {
    super("preview");
  }
}

/**
 * Runs a bulk change in `tx` (I6 to I9; decision 0015). With `apply` null it is a
 * preview: the caller rolls it back. Applied, it is one audit entry (I8), a reschedule
 * record per match (the public pages strike out the old times), and one notice.
 */
async function runBulk(
  tx: Db,
  audit: AuditService,
  user: CurrentUser,
  tournamentId: string,
  change: BulkInput,
  apply: { token: string; notice?: string | undefined } | null,
): Promise<{ preview: BulkPreview; schedule: ScheduleView }> {
  const before = await buildView(tx, user, tournamentId);
  const tz = before.tournament.timeZone;
  const op = change.operation;
  const pitchIds =
    op.kind === "shift" ? (op.pitchId ? [op.pitchId] : []) : [op.fromPitchId, op.toPitchId];
  const pitches = new Map(before.pitches.map((p) => [p.id, p]));
  if (pitchIds.some((id) => !pitches.has(id))) {
    throw new BadRequestException("That pitch is not at this tournament.");
  }
  const plan = planBulk(
    before.fixtures.map((f) => ({
      id: f.id,
      pitchId: f.placement?.pitchId ?? null,
      start: f.placement ? Date.parse(f.placement.startsAt) : null,
      progress: f.result !== null ? "finished" : f.status === "in-progress" ? "in-progress" : null,
    })),
    op,
    {
      from: fromZoned(change.date, change.from, tz).getTime(),
      to: fromZoned(change.date, change.to, tz).getTime(),
    },
  );
  // The matches and the slots they are in now: a stale preview no longer matches (I7).
  const token = createHash("sha256")
    .update(
      plan.moves
        .map((m) => {
          const f = before.fixtures.find((x) => x.id === m.id);
          return `${m.id}@${f?.placement?.startsAt ?? ""}@${f?.placement?.pitchId ?? ""}`;
        })
        .sort()
        .join("\n"),
    )
    .digest("base64url");
  if (apply) {
    if (plan.moves.length === 0) throw new BadRequestException("No matches to change.");
    if (apply.token !== token) {
      throw new ConflictException(
        "The schedule has changed since the preview. Preview the change again.",
      );
    }
  }

  const byId = new Map(before.fixtures.map((f) => [f.id, f]));
  const fixtureLabel = (id: string) => {
    const f = byId.get(id);
    return f ? `${f.ageGroupName} ${f.label}` : id;
  };
  const moves: BulkPreview["moves"] = [];
  for (const m of plan.moves) {
    const f = byId.get(m.id);
    const was = f?.placement;
    const pitch = pitches.get(m.pitchId);
    if (!f || !was || !pitch) continue;
    const startsAt = new Date(m.start);
    const local = toZoned(startsAt, tz);
    await tx.fixture.update({
      where: { id: m.id },
      data: { pitchId: m.pitchId, startsAt, matchDay: new Date(`${local.date}T00:00:00Z`) },
    });
    await tx.matchChange.create({
      data: {
        fixtureId: m.id,
        kind: "RESCHEDULE",
        beforeStartsAt: new Date(was.startsAt),
        beforePitchName: was.pitchName,
        afterStartsAt: startsAt,
        afterPitchName: pitch.name,
        changedById: user.id,
      },
    });
    moves.push({
      fixtureId: m.id,
      label: fixtureLabel(m.id),
      teams: `${f.home.name} v ${f.away.name}`,
      before: { date: was.date, time: was.time, pitchName: was.pitchName },
      after: { ...local, pitchName: pitch.name },
    });
  }

  const schedule = await buildView(tx, user, tournamentId);
  const key = (c: { kind: string; fixtureIds: string[] }) =>
    `${c.kind}:${[...c.fixtureIds].sort().join()}`;
  const had = new Set(before.conflicts.map(key));
  const preview: BulkPreview = {
    moves,
    skipped: plan.skipped.map((s) => ({
      fixtureId: s.id,
      label: fixtureLabel(s.id),
      reason: s.reason,
    })),
    conflicts: schedule.conflicts.filter((c) => !had.has(key(c))),
    notice: draftBulkNotice(change, pitches, moves.length, before.pitches),
    token,
  };

  if (apply) {
    await audit.record(tx, {
      actor: { userId: user.id },
      tournamentId,
      action: "schedule.bulk",
      entityType: "tournament",
      entityId: tournamentId,
      before: {
        change,
        matches: moves.map((m) => ({ id: m.fixtureId, match: m.label, slot: m.before })),
      },
      after: {
        matches: moves.map((m) => ({ id: m.fixtureId, match: m.label, slot: m.after })),
        skipped: preview.skipped.map((s) => `${s.label} (${s.reason})`),
        // Conflicts the organiser went ahead despite (F3, rule 6).
        warnings: preview.conflicts.map((c) => c.message),
      },
    });
    if (apply.notice) {
      await publishNotice(tx, audit, user, tournamentId, null, apply.notice);
    }
  }
  return { preview, schedule };
}

/** "Matches on Pitch 1 from 09:00 to 12:00 on Sat 16 Jan kick off 30 minutes later." */
function draftBulkNotice(
  change: BulkInput,
  pitches: Map<string, { name: string; venueName: string }>,
  count: number,
  all: { venueName: string }[],
): string {
  const severalVenues = new Set(all.map((p) => p.venueName)).size > 1;
  const name = (id: string) => {
    const p = pitches.get(id);
    return p ? pitchLabel(p.venueName, p.name, severalVenues) : "?";
  };
  const op = change.operation;
  const where =
    op.kind === "shift"
      ? op.pitchId
        ? ` on ${name(op.pitchId)}`
        : ""
      : ` on ${name(op.fromPitchId)}`;
  const span =
    change.from === "00:00" && change.to === "23:59"
      ? ""
      : change.to === "23:59"
        ? ` from ${change.from}`
        : ` from ${change.from} to ${change.to}`;
  const what = `${count === 1 ? "The match" : "Matches"}${where}${span} on ${dayName(change.date)}`;
  if (op.kind === "move-pitch") {
    return `${what} ${count === 1 ? "moves" : "move"} to ${name(op.toPitchId)}, at the same times.`;
  }
  const n = Math.abs(op.minutes);
  const amount = n % 60 === 0 ? `${n / 60} ${n === 60 ? "hour" : "hours"}` : `${n} minutes`;
  return `${what} ${count === 1 ? "kicks" : "kick"} off ${amount} ${op.minutes > 0 ? "later" : "earlier"}.`;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

const FIXTURE_INCLUDE = {
  ageGroup: { select: { name: true, tournament: true } },
  pitch: { select: { name: true } },
} as const;

/** The slot a match had before it was postponed, from its latest change that had one. */
async function lastSlot(db: Db, fixtureId: string) {
  const change = await db.matchChange.findFirst({
    where: { fixtureId, beforeStartsAt: { not: null } },
    orderBy: { createdAt: "desc" },
  });
  return change?.beforeStartsAt
    ? { at: change.beforeStartsAt, pitch: change.beforePitchName }
    : null;
}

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
        // A cancelled match has nothing left to place (decision 0015).
        unplaced: own.filter((f) => f.placement === null && f.status !== "cancelled").length,
      };
    }),
    fixtures: shown.map((f) => ({ ...f, feederIds: feedersOf.get(f.id) ?? [] })),
    conflicts,
  };
}
