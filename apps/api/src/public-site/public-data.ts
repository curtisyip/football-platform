import {
  DEFAULT_THEME,
  themeSchema,
  type AgeGroupBracket,
  type DeskFixture,
  type PoolStandings,
  type PublicInfo,
} from "@football/schemas";
import type { Prisma } from "../generated/prisma/client.js";
import { standingsRules } from "../results/access.js";
import {
  blocksOf,
  bracketDeskFixtures,
  bracketView,
  poolTables,
  loadAgeGroupState,
  resolvedRows,
} from "../results/age-group-state.js";
import { DESK_FIXTURE_INCLUDE, toDeskFixture } from "../results/desk-fixture.js";

type Db = Prisma.TransactionClient;

export interface PublicTeam {
  id: string;
  name: string;
  clubName: string;
  withdrawn: boolean;
  poolId: string | null;
  position: number | null;
  /** The squad (P4; decision 0018): full names and shirt numbers only, never birth dates or passports. */
  squad: { name: string; shirtNumber: number | null }[];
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
  /** The slug of the stage section the match is in. */
  bracket: string;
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
  /** The newest audit entry's number, for the live refresh check (J9; decision 0019). */
  version: string;
  /** Tournament-wide notices not cleared, newest first: a banner on every page (I3). */
  notices: { id: string; text: string; createdAt: Date }[];
  ageGroups: PublicAgeGroup[];
  /** The home page's hero, About, key dates and contact (decision 0017). */
  info: PublicInfo;
  venues: { id: string; name: string; address: string | null; pitches: number }[];
  /** Each team's club badge by team id: a logo link or the club's initials (decision 0019). */
  crests: Map<string, { initials: string; logoUrl: string | null }>;
  /**
   * Goal scorers by fixture id, in order (J13; decision 0019). Loaded only when the
   * tournament shows scorers publicly: otherwise empty, so no page can show a name.
   */
  goals: Map<string, PublicGoal[]>;
}

/** One goal on the public site: the side it counts for and who scored it. */
export interface PublicGoal {
  side: "HOME" | "AWAY";
  kind: "PLAYER" | "OWN_GOAL" | "UNKNOWN";
  /** Set for a player's goal whose player is still in the squad. */
  player: { id: string; name: string; shirtNumber: number | null; teamId: string } | null;
}

/** Up to two initials from a club's name, skipping "FC", "AFC" and the like: "Kauri Park FC" is "KP". */
export function initials(clubName: string): string {
  const skip = new Set(["FC", "AFC", "SC", "FFC", "CLUB", "THE", "OF", "AND", "&"]);
  const words = clubName
    .split(/[\s-]+/)
    .filter((w) => /^\p{L}/u.test(w) && !skip.has(w.toUpperCase()));
  const letters = (words.length > 0 ? words : clubName.split(/\s+/))
    .slice(0, 2)
    .map((w) => w[0] ?? "");
  return letters.join("").toUpperCase();
}

/** Loaded tournaments by id, with the newest audit entry they were loaded at. */
const loaded = new Map<
  string,
  { key: string; at: number; value: Promise<PublicTournament | null> }
>();
const MAX_AGE_MS = 60_000;
const MAX_ENTRIES = 100;

/**
 * Everything the public pages show for one tournament, or null if there is none. Only
 * names and results: no contact details ever leave through here (N11).
 *
 * Kept in memory until the tournament's newest audit entry changes: every change is
 * audited (rule 8), so one indexed query tells whether the copy is current, and
 * concurrent requests share one load (Phase 12 rehearsal). A copy is also reloaded after
 * a minute, in case data changed outside the app.
 */
export async function loadPublicTournament(
  db: Db,
  tournamentId: string,
  now = Date.now(),
): Promise<PublicTournament | null> {
  const last = await db.auditEntry.findFirst({
    where: { tournamentId },
    orderBy: { seq: "desc" },
    select: { seq: true, at: true },
  });
  const key = String(last?.seq ?? "none");
  const hit = loaded.get(tournamentId);
  if (hit && hit.key === key && now - hit.at < MAX_AGE_MS) return hit.value;

  const value = loadTournament(db, tournamentId, last?.at ?? null).then((t) =>
    t ? { ...t, version: key } : null,
  );
  loaded.delete(tournamentId);
  loaded.set(tournamentId, { key, at: now, value });
  // Oldest first: a Map keeps insertion order.
  while (loaded.size > MAX_ENTRIES) loaded.delete(loaded.keys().next().value ?? "");
  const forget = () => {
    if (loaded.get(tournamentId)?.value === value) loaded.delete(tournamentId);
  };
  value.then((t) => t ?? forget(), forget);
  return value;
}

/**
 * The tournament's version for the live refresh check (J9; decision 0019): its newest
 * audit entry's number, the same key the loaded copy is kept by. One indexed query. Null
 * when there is no such tournament.
 */
export async function publicVersion(db: Db, tournamentId: string): Promise<string | null> {
  const last = await db.auditEntry.findFirst({
    where: { tournamentId },
    orderBy: { seq: "desc" },
    select: { seq: true },
  });
  return last ? String(last.seq) : null;
}

/** A tournament's scorers by fixture (J13): names and shirt numbers only. */
async function loadGoals(db: Db, tournamentId: string): Promise<Map<string, PublicGoal[]>> {
  const rows = await db.goal.findMany({
    where: { result: { fixture: { ageGroup: { tournamentId } } } },
    orderBy: [{ resultId: "asc" }, { position: "asc" }],
    select: {
      side: true,
      kind: true,
      result: { select: { fixtureId: true } },
      player: { select: { id: true, fullName: true, shirtNumber: true, teamEntryId: true } },
    },
  });
  const goals = new Map<string, PublicGoal[]>();
  for (const g of rows) {
    const list = goals.get(g.result.fixtureId) ?? [];
    list.push({
      side: g.side,
      kind: g.kind,
      player:
        g.kind === "PLAYER" && g.player
          ? {
              id: g.player.id,
              name: g.player.fullName,
              shirtNumber: g.player.shirtNumber,
              teamId: g.player.teamEntryId,
            }
          : null,
    });
    goals.set(g.result.fixtureId, list);
  }
  return goals;
}

/** Forget every loaded tournament (tests). */
export function forgetLoadedTournaments(): void {
  loaded.clear();
}

async function loadTournament(
  db: Db,
  tournamentId: string,
  lastChange: Date | null,
): Promise<Omit<PublicTournament, "version"> | null> {
  const t = await db.tournament.findUnique({
    where: { id: tournamentId },
    include: {
      venues: {
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        select: { id: true, name: true, address: true, _count: { select: { pitches: true } } },
      },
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
              club: { select: { name: true, logoUrl: true } },
              placement: { select: { poolId: true, position: true } },
              players: {
                orderBy: [{ shirtNumber: { sort: "asc", nulls: "last" } }, { fullName: "asc" }],
                select: { fullName: true, shirtNumber: true },
              },
            },
          },
        },
      },
    },
  });
  if (!t) return null;
  const rules = standingsRules(t);

  // Age groups load in parallel; their order is kept.
  const ageGroups: PublicAgeGroup[] = await Promise.all(
    t.ageGroups.map(async (a): Promise<PublicAgeGroup> => {
      const teams: PublicTeam[] = a.teamEntries
        .filter((e) => e.status === "CONFIRMED" || e.placement)
        .map((e) => ({
          id: e.id,
          name: e.name,
          clubName: e.club.name,
          withdrawn: e.status === "WITHDRAWN",
          poolId: e.placement?.poolId ?? null,
          position: e.placement?.position ?? null,
          squad: e.players.map((p) => ({ name: p.fullName, shirtNumber: p.shirtNumber })),
        }));
      const base = {
        id: a.id,
        name: a.name,
        locked: a.drawLockedAt !== null,
        standingsPublic: a.standingsPublic,
        teams,
      };
      if (!a.drawLockedAt) {
        return { ...base, pools: [], brackets: [], placings: [], routes: [] };
      }
      const [state, poolMatches] = await Promise.all([
        loadAgeGroupState(db, a.id),
        db.fixture.findMany({
          where: { ageGroupId: a.id, stage: "POOL" },
          include: DESK_FIXTURE_INCLUDE,
          orderBy: { sequence: "asc" },
        }),
      ]);
      const view = bracketView(state, rules);
      const tables = poolTables(state, { rules });
      const fedFixtures = bracketDeskFixtures(state, rules);
      const byCode = new Map(view.brackets.flatMap((b) => b.fixtures).map((f) => [f.id, f]));
      const routes: PoolRoute[] = [];
      const blockOf = blocksOf(state);
      for (const row of resolvedRows(state)) {
        const generated = state.generated.get(row.code);
        const shown = byCode.get(row.id);
        const at = blockOf.get(row.code);
        if (!generated || !shown || !at) continue;
        for (const side of ["home", "away"] as const) {
          const source = generated[side];
          if (source.kind !== "position") continue;
          const pool = state.pools.find((p) => p.name === source.group);
          if (!pool || pool.placements.length === 0) continue;
          const other = side === "home" ? shown.away : shown.home;
          routes.push({
            poolId: pool.id,
            position: source.position,
            label: row.label,
            bracket: at.slug,
            opponent: other.name,
            opponentKnown: other.id !== null,
          });
        }
      }
      routes.sort((x, y) => x.position - y.position);
      return {
        ...base,
        // Groups whose teams are known: the draw's, and later stages' once they are filled.
        pools: tables.flatMap((standings) => {
          const pool = state.pools.find((p) => p.id === standings.poolId);
          if (!pool) return [];
          const drawn = teams
            .filter((tm) => tm.poolId === pool.id)
            .sort((x, y) => (x.position ?? 0) - (y.position ?? 0));
          return [
            {
              id: pool.id,
              name: standings.groupName,
              teams: drawn,
              standings,
              matches: poolMatches
                .filter((f) => f.poolId === pool.id)
                .map((f) => fedFixtures.get(f.id) ?? toDeskFixture(f)),
            },
          ];
        }),
        brackets: view.brackets,
        placings: view.placings,
        routes,
      };
    }),
  );

  return {
    id: t.id,
    name: t.name,
    startDate: t.startDate,
    endDate: t.endDate,
    timeZone: t.timeZone,
    updatedAt: lastChange ?? t.createdAt,
    notices: await db.notice.findMany({
      where: { tournamentId, fixtureId: null, clearedAt: null },
      orderBy: { createdAt: "desc" },
      select: { id: true, text: true, createdAt: true },
    }),
    ageGroups,
    info: {
      theme: themeSchema.catch(DEFAULT_THEME).parse(t.theme),
      heroImageUrl: t.heroImageUrl,
      heroVideoUrl: t.heroVideoUrl,
      about: t.about,
      keyDates: t.keyDates,
      contactName: t.contactName,
      contactEmail: t.contactEmail,
      showScorers: t.showScorers,
    },
    goals: t.showScorers ? await loadGoals(db, tournamentId) : new Map(),
    crests: new Map(
      t.ageGroups.flatMap((a) =>
        a.teamEntries.map(
          (e) => [e.id, { initials: initials(e.club.name), logoUrl: e.club.logoUrl }] as const,
        ),
      ),
    ),
    venues: t.venues.map((v) => ({
      id: v.id,
      name: v.name,
      address: v.address,
      pitches: v._count.pitches,
    })),
  };
}
