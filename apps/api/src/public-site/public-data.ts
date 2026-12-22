import { parseSource } from "@football/engine";
import type { AgeGroupBracket, DeskFixture, PoolStandings } from "@football/schemas";
import type { Prisma } from "../generated/prisma/client.js";
import { standingsRules } from "../results/access.js";
import { bracketView, loadAgeGroupState } from "../results/age-group-state.js";
import { DESK_FIXTURE_INCLUDE, toDeskFixture } from "../results/desk-fixture.js";
import { standingsOf, toPoolStandings } from "../results/pool-standings.js";

type Db = Prisma.TransactionClient;

export interface PublicTeam {
  id: string;
  name: string;
  clubName: string;
  withdrawn: boolean;
  poolId: string | null;
  position: number | null;
}

export interface PublicPool {
  id: string;
  name: string;
  /** In draw order. */
  teams: PublicTeam[];
  /** Always computed; pages show it only when the age group's standings are public (J6). */
  standings: PoolStandings;
  matches: DeskFixture[];
}

/** Where a team could go from each pool position (J3's bracket path before pools end). */
export interface PoolRoute {
  poolId: string;
  position: number;
  label: string;
  bracket: "CUP" | "PLATE";
  /** The other side: a team once known, otherwise the rule in words. */
  opponent: string;
  opponentKnown: boolean;
}

export interface PublicAgeGroup {
  id: string;
  name: string;
  locked: boolean;
  standingsPublic: boolean;
  teams: PublicTeam[];
  pools: PublicPool[];
  brackets: AgeGroupBracket["brackets"];
  placings: AgeGroupBracket["placings"];
  routes: PoolRoute[];
}

export interface PublicTournament {
  id: string;
  name: string;
  startDate: Date;
  endDate: Date;
  timeZone: string;
  /** When anything in the tournament last changed: its newest audit entry (J5, J9). */
  updatedAt: Date;
  ageGroups: PublicAgeGroup[];
}

/**
 * Everything the public pages show for one tournament, or null if there is none. Only
 * names and results: no contact details ever leave through here (N11).
 */
export async function loadPublicTournament(
  db: Db,
  tournamentId: string,
): Promise<PublicTournament | null> {
  const t = await db.tournament.findUnique({
    where: { id: tournamentId },
    include: {
      ageGroups: {
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        include: {
          pools: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }] },
          teamEntries: {
            orderBy: { name: "asc" },
            select: {
              id: true,
              name: true,
              status: true,
              club: { select: { name: true } },
              placement: { select: { poolId: true, position: true } },
            },
          },
        },
      },
    },
  });
  if (!t) return null;
  const last = await db.auditEntry.findFirst({
    where: { tournamentId },
    orderBy: { seq: "desc" },
    select: { at: true },
  });
  const rules = standingsRules(t);

  const ageGroups: PublicAgeGroup[] = [];
  for (const a of t.ageGroups) {
    const teams: PublicTeam[] = a.teamEntries
      .filter((e) => e.status === "CONFIRMED" || e.placement)
      .map((e) => ({
        id: e.id,
        name: e.name,
        clubName: e.club.name,
        withdrawn: e.status === "WITHDRAWN",
        poolId: e.placement?.poolId ?? null,
        position: e.placement?.position ?? null,
      }));
    const base = {
      id: a.id,
      name: a.name,
      locked: a.drawLockedAt !== null,
      standingsPublic: a.standingsPublic,
      teams,
    };
    if (!a.drawLockedAt) {
      ageGroups.push({ ...base, pools: [], brackets: [], placings: [], routes: [] });
      continue;
    }
    const state = await loadAgeGroupState(db, a.id);
    const poolMatches = await db.fixture.findMany({
      where: { ageGroupId: a.id, stage: "POOL" },
      include: DESK_FIXTURE_INCLUDE,
      orderBy: { sequence: "asc" },
    });
    const view = bracketView(state, rules);
    const byCode = new Map(view.brackets.flatMap((b) => b.fixtures).map((f) => [f.id, f]));
    const routes: PoolRoute[] = [];
    for (const row of state.bracket) {
      for (const side of ["home", "away"] as const) {
        const text = side === "home" ? row.homeSource : row.awaySource;
        if (!text) continue;
        const source = parseSource(text);
        if (source.kind !== "pool") continue;
        const pool = state.pools.find((p) => p.name === source.poolName);
        const shown = byCode.get(row.id);
        if (!pool || !shown) continue;
        const other = side === "home" ? shown.away : shown.home;
        routes.push({
          poolId: pool.id,
          position: source.position,
          label: row.label,
          bracket: row.stage === "PLATE" ? "PLATE" : "CUP",
          opponent: other.name,
          opponentKnown: other.id !== null,
        });
      }
    }
    routes.sort((x, y) => x.position - y.position);
    ageGroups.push({
      ...base,
      pools: state.pools.map((pool) => ({
        id: pool.id,
        name: pool.name,
        teams: teams
          .filter((tm) => tm.poolId === pool.id)
          .sort((x, y) => (x.position ?? 0) - (y.position ?? 0)),
        standings: toPoolStandings(pool, standingsOf(pool, rules)),
        matches: poolMatches.filter((f) => f.poolId === pool.id).map((f) => toDeskFixture(f)),
      })),
      brackets: view.brackets,
      placings: view.placings,
      routes,
    });
  }

  return {
    id: t.id,
    name: t.name,
    startDate: t.startDate,
    endDate: t.endDate,
    timeZone: t.timeZone,
    updatedAt: last?.at ?? t.createdAt,
    ageGroups,
  };
}
