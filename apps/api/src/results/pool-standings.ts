import {
  computeStandings,
  type PoolResult,
  type Standings,
  type StandingsRules,
} from "@football/engine";
import type { PoolStandings } from "@football/schemas";
import type { Prisma } from "../generated/prisma/client.js";

type Db = Prisma.TransactionClient;

/** Everything a pool's table is derived from (domain model principle 3). */
export async function loadPool(db: Db, poolId: string) {
  return db.pool.findUniqueOrThrow({
    where: { id: poolId },
    include: {
      placements: {
        orderBy: { position: "asc" },
        include: { teamEntry: { select: { id: true, name: true, status: true } } },
      },
      fixtures: { where: { stage: "POOL" }, include: { result: true } },
      tieDecisions: true,
    },
  });
}
export type LoadedPool = Awaited<ReturnType<typeof loadPool>>;

export interface StandingsOptions {
  /** Pretend this fixture had this result (null: no result), for a correction preview. */
  override?: { fixtureId: string; result: PoolResult | null };
  /** Leave out a stored decision for this set of teams (to replace it). */
  ignoreDecisionKey?: string;
  /** Add this decision, as if it were stored (to check what it would do). */
  extraDecision?: readonly string[];
}

/** A stored pool result as the standings count it: a shoot-out names its winner. */
export function poolResultOf(result: {
  homeGoals: number;
  awayGoals: number;
  decidedBy: string | null;
  homePenalties: number | null;
  awayPenalties: number | null;
}): PoolResult {
  const shootOut =
    result.decidedBy === "PENALTIES" &&
    result.homePenalties != null &&
    result.awayPenalties != null;
  return {
    homeGoals: result.homeGoals,
    awayGoals: result.awayGoals,
    shootOutWinner: shootOut
      ? (result.homePenalties ?? 0) > (result.awayPenalties ?? 0)
        ? "home"
        : "away"
      : null,
  };
}

export const tieSetKey = (teamIds: readonly string[]) => [...teamIds].sort().join("|");

export function standingsOf(
  pool: LoadedPool,
  rules: StandingsRules,
  options: StandingsOptions = {},
): Standings {
  return computeStandings({
    teamIds: pool.placements.map((p) => p.teamEntry.id),
    fixtures: pool.fixtures.flatMap((f) => {
      if (!f.homeTeamId || !f.awayTeamId) return [];
      const overridden = options.override?.fixtureId === f.id;
      const result = overridden
        ? (options.override?.result ?? null)
        : f.result
          ? poolResultOf(f.result)
          : null;
      return [{ homeTeamId: f.homeTeamId, awayTeamId: f.awayTeamId, result }];
    }),
    rules,
    decisions: [
      ...pool.tieDecisions
        .filter((d) => d.setKey !== options.ignoreDecisionKey)
        .map((d) => ({ order: d.teamIds })),
      ...(options.extraDecision ? [{ order: options.extraDecision }] : []),
    ],
  });
}

export function teamNames(
  pool: LoadedPool,
): Map<string, { id: string; name: string; withdrawn: boolean }> {
  return new Map(
    pool.placements.map((p) => [
      p.teamEntry.id,
      { id: p.teamEntry.id, name: p.teamEntry.name, withdrawn: p.teamEntry.status === "WITHDRAWN" },
    ]),
  );
}

export function toPoolStandings(pool: LoadedPool, standings: Standings): PoolStandings {
  const names = teamNames(pool);
  const ref = (id: string) => {
    const t = names.get(id);
    return { id, name: t?.name ?? "?" };
  };
  return {
    poolId: pool.id,
    poolName: pool.name,
    complete: standings.complete,
    rows: standings.rows.map(({ teamId, ...row }) => ({
      team: ref(teamId),
      withdrawn: names.get(teamId)?.withdrawn ?? false,
      ...row,
    })),
    unresolvedTies: standings.unresolvedTies.map((tie) => tie.map(ref)),
  };
}
