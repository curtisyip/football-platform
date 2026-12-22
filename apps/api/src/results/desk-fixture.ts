import type { DeskFixture, FixtureTeam, Result } from "@football/schemas";
import { toZoned } from "../common/zoned-time.js";
import type { Prisma } from "../generated/prisma/client.js";

type Db = Prisma.TransactionClient;

export const DESK_FIXTURE_INCLUDE = {
  result: true,
  ageGroup: {
    select: {
      id: true,
      name: true,
      tournamentId: true,
      sortOrder: true,
      tournament: { select: { timeZone: true } },
    },
  },
  pitch: { select: { id: true, name: true, venue: { select: { name: true } } } },
  changes: { orderBy: { createdAt: "desc" }, take: 1 },
  notices: { where: { clearedAt: null }, orderBy: { createdAt: "desc" } },
  pool: { select: { name: true } },
  homeTeam: { select: { id: true, name: true, status: true } },
  awayTeam: { select: { id: true, name: true, status: true } },
} as const;

type FixtureRow = Prisma.FixtureGetPayload<{ include: typeof DESK_FIXTURE_INCLUDE }>;

/** A fixture of this tournament, or "not found" (A3). */
export async function loadDeskFixture(db: Db, tournamentId: string, fixtureId: string) {
  const row = await db.fixture.findFirst({
    where: { id: fixtureId, ageGroup: { tournamentId } },
    include: DESK_FIXTURE_INCLUDE,
  });
  return row;
}

export function toResult(row: {
  outcome: "PLAYED" | "FORFEIT";
  forfeitedBy: "HOME" | "AWAY" | null;
  homeGoals: number;
  awayGoals: number;
  decidedBy: "NORMAL" | "EXTRA_TIME" | "PENALTIES" | null;
  homePenalties: number | null;
  awayPenalties: number | null;
}): Result {
  return {
    outcome: row.outcome,
    forfeitedBy: row.forfeitedBy,
    homeGoals: row.homeGoals,
    awayGoals: row.awayGoals,
    decidedBy: row.decidedBy,
    homePenalties: row.homePenalties,
    awayPenalties: row.awayPenalties,
  };
}

/**
 * A fixture for the desk. Pool fixtures carry their teams; bracket fixtures need their
 * sides resolved first (see age-group-state.ts), passed as `sides`.
 */
export function toDeskFixture(
  f: FixtureRow,
  sides?: { home: FixtureTeam; away: FixtureTeam },
): DeskFixture {
  const home = f.homeTeam ?? { id: "", name: "?", status: "CONFIRMED" as const };
  const away = f.awayTeam ?? { id: "", name: "?", status: "CONFIRMED" as const };
  const withdrawn = home.status === "WITHDRAWN" || away.status === "WITHDRAWN";
  const tz = f.ageGroup.tournament.timeZone;
  const slot = (at: Date | null, pitchName: string | null) =>
    at ? { ...toZoned(at, tz), pitchName: pitchName ?? "" } : null;
  const change = f.changes[0];
  const unresolved = f.state === "CANCELLED" && !f.result && f.stage !== "POOL";
  return {
    id: f.id,
    ageGroupId: f.ageGroup.id,
    ageGroupName: f.ageGroup.name,
    stage: f.stage,
    poolName: f.pool?.name ?? null,
    label: f.label,
    sequence: f.sequence,
    home: sides?.home ?? { id: home.id, name: home.name },
    away: sides?.away ?? { id: away.id, name: away.name },
    winner: null,
    status: f.result
      ? f.result.outcome === "FORFEIT"
        ? "not-played"
        : "finished"
      : f.state === "CANCELLED"
        ? "cancelled"
        : f.state === "POSTPONED"
          ? "postponed"
          : f.startedAt
            ? "in-progress"
            : "awaiting",
    startedAt: f.startedAt?.toISOString() ?? null,
    matchDay: f.matchDay?.toISOString().slice(0, 10) ?? null,
    placement:
      f.pitch && f.startsAt
        ? {
            pitchId: f.pitch.id,
            pitchName: f.pitch.name,
            venueName: f.pitch.venue.name,
            startsAt: f.startsAt.toISOString(),
            ...toZoned(f.startsAt, f.ageGroup.tournament.timeZone),
          }
        : null,
    lastChange: change
      ? {
          kind: change.kind,
          before: slot(change.beforeStartsAt, change.beforePitchName),
          after: slot(change.afterStartsAt, change.afterPitchName),
          at: change.createdAt.toISOString(),
          atLocal: toZoned(change.createdAt, tz),
        }
      : null,
    notices: f.notices.map((n) => ({
      text: n.text,
      at: n.createdAt.toISOString(),
      atLocal: toZoned(n.createdAt, tz),
    })),
    resultVersion: f.resultVersion,
    result: f.result ? toResult(f.result) : null,
    flags: [
      ...(withdrawn ? (["withdrawn-team"] as const) : []),
      ...(unresolved ? (["cancelled-unresolved"] as const) : []),
    ],
  };
}
