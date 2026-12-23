import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  drawLockProblems,
  proposeDraw,
  findSameClubInPools,
  getFormat,
  sameClubMessage,
  type CompetitionStructure,
} from "@football/engine";
import type {
  AgeGroupChangeResult,
  CurrentUser,
  DrawInput,
  LockPreview,
  PairingPreview,
  SwapInput,
  SwapPreview,
} from "@football/schemas";
import { AgeGroupsService } from "../age-groups/age-groups.service.js";
import { PrismaService } from "../database/prisma.service.js";
import {
  describeFixtures,
  fixtureRows,
  readStructure,
  structureOf,
  templateStructure,
} from "./structure.js";
import { Prisma } from "../generated/prisma/client.js";
import { holdAppointments, restoreAppointments } from "./referee-holds.js";

type Tx = Prisma.TransactionClient;

/** The draw shown no longer matches the age group, or a placement raced with it. */
const CHANGED = "The teams, seeds or pools changed since this draw was shown. Show the draw again.";

/** What the draw looks like now: pools in order, with their confirmed teams by position. */
interface DrawState {
  ageGroupId: string;
  name: string;
  format: string;
  lockedAt: Date | null;
  /** What the age group plays: stored at lock, otherwise what its format gives now. */
  structure: CompetitionStructure;
  /** The organiser set the structure: its groups' sizes are what the draw must fill. */
  custom: boolean;
  /** Pools of groups fed by an earlier stage (created at lock): never placed into. */
  fedPools: { id: string; name: string }[];
  pools: {
    id: string;
    name: string;
    teams: { id: string; name: string; clubId: string; clubName: string; position: number }[];
  }[];
  unplaced: number;
  teamNames: Map<string, string>;
}

/**
 * Draw lock, unlock and swaps after lock (D4, D5, E1; decision 0005). Fixtures come from
 * the pure generator in @football/engine. Every change is audited through
 * AgeGroupsService.change, so ownership (A3) and the audit log (L1) always apply.
 */
@Injectable()
export class DrawService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ageGroups: AgeGroupsService,
  ) {}

  async lockPreview(
    user: CurrentUser,
    tournamentId: string,
    ageGroupId: string,
  ): Promise<LockPreview> {
    await this.ageGroups.getDetail(user, tournamentId, ageGroupId); // ownership (A3)
    const state = await loadDraw(this.prisma, ageGroupId);
    const problems = lockProblems(state);
    const held = await this.prisma.heldRefereeAppointment.count({ where: { ageGroupId } });
    return {
      ready: problems.length === 0,
      problems,
      warnings: [
        ...sameClubWarnings(state),
        ...(held > 0
          ? [
              `${held} referee ${held === 1 ? "appointment was" : "appointments were"} kept from before the unlock. Matches with the same teams get their referee back; the others lose it.`,
            ]
          : []),
      ],
      fixtures:
        problems.length === 0
          ? describeFixtures(state.structure, drawGroups(state), state.teamNames)
          : [],
    };
  }

  lock(user: CurrentUser, tournamentId: string, ageGroupId: string): Promise<AgeGroupChangeResult> {
    return this.ageGroups.change(user, tournamentId, ageGroupId, "", async (tx) => {
      const state = await loadDraw(tx, ageGroupId);
      const problems = lockProblems(state);
      if (problems.length > 0)
        throw new ConflictException(`The draw cannot be locked yet. ${problems.join(" ")}`);
      // Groups fed by an earlier stage get their pools now; their teams come later.
      const drawn = new Set(state.pools.map((p) => p.name));
      const fedGroups = state.structure.stages
        .flatMap((st) => st.groups)
        .filter((g) => !drawn.has(g.code));
      const fedPools = [];
      for (const [i, g] of fedGroups.entries()) {
        fedPools.push(
          await tx.pool.create({
            data: { ageGroupId, name: g.code, sortOrder: state.pools.length + i },
            select: { id: true, name: true },
          }),
        );
      }
      const fixtures = generate({ ...state, fedPools });
      await tx.fixture.createMany({ data: fixtures });
      const referees = await restoreAppointments(tx, ageGroupId);
      await tx.ageGroup.update({
        where: { id: ageGroupId },
        data: {
          drawLockedAt: new Date(),
          structure: state.structure as unknown as Prisma.InputJsonValue,
        },
      });
      return {
        entries: [
          {
            action: "draw.lock",
            entityType: "age-group",
            entityId: ageGroupId,
            before: { locked: false },
            after: {
              locked: true,
              fixtures: fixtures.length,
              pools: Object.fromEntries(
                state.pools.map((p) => [p.name, p.teams.map((t) => t.name)]),
              ),
              ...(referees.restored + referees.dropped.length > 0
                ? {
                    refereeAppointmentsRestored: referees.restored,
                    refereeAppointmentsDropped: referees.dropped,
                  }
                : {}),
            },
          },
        ],
        warnings: [
          ...sameClubWarnings(state).map((message) => ({
            code: "same-club-in-pool" as const,
            message,
          })),
          ...referees.warnings,
        ],
      };
    });
  }

  /** Undo a lock while no fixture has a time or a result (decision 0005 §4). */
  unlock(
    user: CurrentUser,
    tournamentId: string,
    ageGroupId: string,
  ): Promise<AgeGroupChangeResult> {
    return this.ageGroups.change(user, tournamentId, ageGroupId, "", async (tx, ageGroup) => {
      if (!ageGroup.drawLockedAt)
        throw new ConflictException(`The ${ageGroup.name} draw is not locked.`);
      const fixtures = await tx.fixture.findMany({ where: { ageGroupId }, select: { id: true } });
      const usage = await fixtureUsage(
        tx,
        fixtures.map((f) => f.id),
      );
      if (usage.scheduled + usage.results > 0) {
        throw new ConflictException(
          "The draw cannot be unlocked because some matches have kicked off, have a match day or have a result.",
        );
      }
      // Referees keep their matches until the next lock (R2; decision 0018 §6).
      const held = await holdAppointments(tx, ageGroupId);
      await tx.fixture.deleteMany({ where: { ageGroupId } });
      // Teams withdrawn after lock kept their place; unlocked, they leave their pool as
      // a withdrawal before lock would (decision 0005 §5).
      const freed = await tx.poolPlacement.deleteMany({
        where: { ageGroupId, teamEntry: { status: "WITHDRAWN" } },
      });
      // Pools of groups fed by an earlier stage go; a format's structure is made again at
      // the next lock, while the organiser's own is kept (decision 0012).
      const custom = await tx.ageGroup.findUniqueOrThrow({
        where: { id: ageGroupId },
        select: { customStructure: true, structure: true },
      });
      const drawnCodes = drawGroupCodes(custom.customStructure ? custom.structure : null);
      if (drawnCodes) {
        await tx.pool.deleteMany({ where: { ageGroupId, name: { notIn: [...drawnCodes] } } });
      }
      await tx.ageGroup.update({
        where: { id: ageGroupId },
        data: custom.customStructure
          ? { drawLockedAt: null }
          : { drawLockedAt: null, structure: Prisma.DbNull },
      });
      return {
        entries: [
          {
            action: "draw.unlock",
            entityType: "age-group",
            entityId: ageGroupId,
            before: { locked: true, fixtures: fixtures.length },
            after: {
              locked: false,
              fixtures: 0,
              withdrawnTeamsRemovedFromPools: freed.count,
              ...(held > 0 ? { refereeAppointmentsHeld: held } : {}),
            },
          },
        ],
      };
    });
  }

  async swapPreview(
    user: CurrentUser,
    tournamentId: string,
    ageGroupId: string,
    input: SwapInput,
  ): Promise<SwapPreview> {
    await this.ageGroups.getDetail(user, tournamentId, ageGroupId); // ownership (A3)
    return this.prisma.$transaction(async (tx) => (await planSwap(tx, ageGroupId, input)).preview);
  }

  /**
   * Makes the seeded draw (D2; decision 0013): every confirmed team is placed from the
   * draw number, replacing the current placements. Only before lock. The draw is made
   * again here and must match what the organiser was shown (rule 7).
   */
  makeDraw(
    user: CurrentUser,
    tournamentId: string,
    ageGroupId: string,
    input: DrawInput,
  ): Promise<AgeGroupChangeResult> {
    return this.ageGroups.change(user, tournamentId, ageGroupId, CHANGED, async (tx) => {
      const state = await loadDraw(tx, ageGroupId);
      if (state.lockedAt) {
        throw new ConflictException(
          `The ${state.name} draw is locked. Unlock it to make a new draw.`,
        );
      }
      const teams = await tx.teamEntry.findMany({
        where: { ageGroupId, status: "CONFIRMED" },
        include: { club: true, placement: true },
      });
      const groups = state.structure.stages[0]?.groups ?? [];
      const capacity = (name: string) =>
        (state.custom ? groups.find((g) => g.code === name)?.size : undefined) ??
        getFormat(state.format).poolSize.max;
      const proposal = proposeDraw(
        teams.map((t) => ({ id: t.id, name: t.name, seed: t.seed })),
        state.pools.map((p) => ({ name: p.name, capacity: capacity(p.name) })),
        input.drawNumber,
      );
      if (proposal.problems.length > 0) throw new BadRequestException(proposal.problems.join(" "));

      const poolId = new Map(state.pools.map((p) => [p.name, p.id]));
      const shown = new Map(input.placements.map((p) => [p.teamId, p.poolId]));
      const same =
        shown.size === input.placements.length &&
        shown.size === proposal.placements.length &&
        proposal.placements.every((p) => shown.get(p.teamId) === poolId.get(p.poolName));
      if (!same) throw new ConflictException(CHANGED);

      const poolName = new Map(state.pools.map((p) => [p.id, p.name]));
      const where = (t: (typeof teams)[number]) =>
        t.placement
          ? { pool: poolName.get(t.placement.poolId) ?? null, position: t.placement.position }
          : null;
      const byId = new Map(teams.map((t) => [t.id, t]));
      await tx.poolPlacement.deleteMany({ where: { ageGroupId } });
      await tx.poolPlacement.createMany({
        data: proposal.placements.map((p) => ({
          teamEntryId: p.teamId,
          ageGroupId,
          poolId: poolId.get(p.poolName) ?? "",
          position: p.position,
        })),
      });
      const warnings = findSameClubInPools(
        proposal.placements.map((p) => {
          const t = byId.get(p.teamId);
          return {
            teamName: t?.name ?? "",
            clubId: t?.clubId ?? "",
            clubName: t?.club.name ?? "",
            poolName: p.poolName,
          };
        }),
      ).map((group) => ({ code: "same-club-in-pool" as const, message: sameClubMessage(group) }));
      return {
        entries: [
          {
            action: "draw.make",
            entityType: "age-group",
            entityId: ageGroupId,
            before: Object.fromEntries(teams.map((t) => [t.name, where(t)])),
            after: {
              drawNumber: input.drawNumber,
              ...Object.fromEntries(
                proposal.placements.map((p) => [
                  byId.get(p.teamId)?.name ?? p.teamId,
                  { pool: p.poolName, position: p.position, pot: p.pot },
                ]),
              ),
            },
          },
        ],
        warnings,
      };
    });
  }

  /**
   * Swaps two teams between pools, each taking the other's draw position. After lock the
   * two pools' fixtures are regenerated; other pools' fixtures are left untouched.
   */
  swap(
    user: CurrentUser,
    tournamentId: string,
    ageGroupId: string,
    input: SwapInput,
  ): Promise<AgeGroupChangeResult> {
    return this.ageGroups.change(user, tournamentId, ageGroupId, "", async (tx) => {
      const plan = await planSwap(tx, ageGroupId, input);
      if (plan.preview.scheduledAffected + plan.preview.resultsAffected > 0) {
        throw new ConflictException(
          "Some matches in these pools have kicked off, have a match day or have a result. Clear them before swapping teams.",
        );
      }
      const { a, b } = plan;
      await tx.poolPlacement.deleteMany({ where: { teamEntryId: { in: [a.id, b.id] } } });
      await tx.poolPlacement.createMany({
        data: [
          { teamEntryId: a.id, ageGroupId, poolId: b.poolId, position: b.position },
          { teamEntryId: b.id, ageGroupId, poolId: a.poolId, position: a.position },
        ],
      });
      let referees: Awaited<ReturnType<typeof restoreAppointments>> = {
        restored: 0,
        dropped: [],
        warnings: [],
      };
      if (plan.locked) {
        await holdAppointments(tx, ageGroupId, [a.poolId, b.poolId]);
        await tx.fixture.deleteMany({
          where: { ageGroupId, poolId: { in: [a.poolId, b.poolId] } },
        });
        await tx.fixture.createMany({ data: plan.newFixtures });
        referees = await restoreAppointments(tx, ageGroupId);
      }
      return {
        entries: [
          {
            action: "draw.swap",
            entityType: "age-group",
            entityId: ageGroupId,
            before: {
              [a.name]: { pool: a.poolName, position: a.position },
              [b.name]: { pool: b.poolName, position: b.position },
            },
            after: {
              [a.name]: { pool: b.poolName, position: b.position },
              [b.name]: { pool: a.poolName, position: a.position },
              fixturesRemoved: plan.preview.removed.length,
              fixturesAdded: plan.preview.added.length,
              ...(referees.dropped.length > 0
                ? { refereeAppointmentsDropped: referees.dropped }
                : {}),
            },
          },
        ],
        warnings: [
          ...plan.sameClub.map((message) => ({ code: "same-club-in-pool" as const, message })),
          ...referees.warnings,
        ],
      };
    });
  }
}

async function loadDraw(db: Tx, ageGroupId: string): Promise<DrawState> {
  const row = await db.ageGroup.findUniqueOrThrow({
    where: { id: ageGroupId },
    include: {
      pools: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }] },
      teamEntries: { include: { club: true, placement: true } },
      tournament: { select: { cupSeeding: true, plateSeeding: true } },
      fixtures: {
        where: { stage: { not: "POOL" } },
        select: { code: true, homeSource: true, awaySource: true },
      },
    },
  });
  const counted = row.drawLockedAt
    ? row.teamEntries // after lock, withdrawn teams keep their place (decision 0005 §5)
    : row.teamEntries.filter((t) => t.status === "CONFIRMED");
  const drawn = drawGroupCodes(row.customStructure ? row.structure : null);
  const isDrawPool = (name: string) => drawn === null || drawn.has(name);
  const pools = row.pools
    .filter((p) => isDrawPool(p.name))
    .map((pool) => ({
      id: pool.id,
      name: pool.name,
      teams: counted
        .filter((t) => t.placement?.poolId === pool.id)
        .map((t) => ({
          id: t.id,
          name: t.name,
          clubId: t.clubId,
          clubName: t.club.name,
          position: t.placement?.position ?? 0,
        }))
        .sort((x, y) => x.position - y.position),
    }));
  const poolSizes = new Map(pools.map((p) => [p.name, p.teams.length]));
  const structure =
    structureOf({
      format: row.format,
      structure: row.structure,
      drawLockedAt: row.drawLockedAt,
      poolSizes,
      matches: row.fixtures,
    }) ?? templateStructure(row.format, row.tournament, poolSizes);
  return {
    ageGroupId,
    name: row.name,
    format: row.format,
    lockedAt: row.drawLockedAt,
    structure,
    custom: row.customStructure,
    fedPools: row.pools.filter((p) => !isDrawPool(p.name)).map((p) => ({ id: p.id, name: p.name })),
    pools,
    unplaced: counted.filter((t) => t.status === "CONFIRMED" && !t.placement).length,
    teamNames: new Map(row.teamEntries.map((t) => [t.id, t.name])),
  };
}

function lockProblems(state: DrawState): string[] {
  if (state.lockedAt) return [`The ${state.name} draw is already locked.`];
  if (state.custom) {
    // The organiser's groups: each must hold exactly its size (decision 0012).
    const groups = state.structure.stages[0]?.groups ?? [];
    const problems = groups.flatMap((g) => {
      const count = state.pools.find((p) => p.name === g.code)?.teams.length ?? 0;
      return count === g.size ? [] : [`${g.name} has ${count} of ${g.size} teams.`];
    });
    if (state.unplaced > 0) {
      problems.push(
        `${state.unplaced} confirmed ${state.unplaced === 1 ? "team is" : "teams are"} not in a group.`,
      );
    }
    return problems;
  }
  return drawLockProblems(
    state.pools.map((p) => ({ poolName: p.name, teamCount: p.teams.length })),
    getFormat(state.format).poolSize,
    state.unplaced,
  );
}

/** Codes of the groups the draw fills; null when every pool is one (a format's pools). */
export function drawGroupCodes(structure: Prisma.JsonValue | null): Set<string> | null {
  if (structure === null) return null;
  const parsed = readStructure(structure);
  return new Set((parsed.stages[0]?.groups ?? []).map((g) => g.code));
}

function drawGroups(state: DrawState) {
  const fed = state.fedPools.map((p) => ({ poolId: p.id, name: p.name, teamIds: [] }));
  return [
    ...fed,
    ...state.pools.map((p) => ({
      poolId: p.id,
      name: p.name,
      teamIds: p.teams.map((t) => t.id),
    })),
  ];
}

/** Every fixture row the structure gives with this draw (E1, E2). */
function generate(state: DrawState) {
  return fixtureRows(state.ageGroupId, state.structure, drawGroups(state));
}
type FixtureRow = ReturnType<typeof generate>[number];

function sameClubWarnings(state: DrawState): string[] {
  return findSameClubInPools(
    state.pools.flatMap((p) =>
      p.teams.map((t) => ({
        teamName: t.name,
        clubId: t.clubId,
        clubName: t.clubName,
        poolName: p.name,
      })),
    ),
  ).map(sameClubMessage);
}

function describe(fixtures: readonly FixtureRow[], names: Map<string, string>): PairingPreview[] {
  return fixtures.map((f) => ({
    label: f.label,
    home: names.get(f.homeTeamId ?? "") ?? "?",
    away: names.get(f.awayTeamId ?? "") ?? "?",
  }));
}

/**
 * How many of these fixtures have a time or a result. Results and kick-off count from
 * Phase 4, match days from decision 0012 §7; times arrive with scheduling (Phase 9), which
 * must extend this one function. It guards both unlocking and swapping (decision 0005 §3, §4).
 */
async function fixtureUsage(
  tx: Tx,
  fixtureIds: string[],
): Promise<{ scheduled: number; results: number }> {
  if (fixtureIds.length === 0) return { scheduled: 0, results: 0 };
  // Kicked off counts as used: the match is under way (decision 0007 §7).
  // One after another: a transaction has one connection (pg 9 refuses parallel queries).
  const results = await tx.result.count({ where: { fixtureId: { in: fixtureIds } } });
  // A match day counts too: unlocking or swapping would lose it (decision 0012 §7).
  const started = await tx.fixture.count({
    where: {
      id: { in: fixtureIds },
      OR: [
        { startedAt: { not: null } },
        { matchDay: { not: null } },
        { startsAt: { not: null } },
        { state: { not: "SCHEDULED" } },
      ],
    },
  });
  return { scheduled: started, results };
}

async function planSwap(tx: Tx, ageGroupId: string, input: SwapInput) {
  const state = await loadDraw(tx, ageGroupId);
  const find = (teamId: string) => {
    for (const pool of state.pools) {
      const team = pool.teams.find((t) => t.id === teamId);
      if (team) return { ...team, poolId: pool.id, poolName: pool.name };
    }
    if (!state.teamNames.has(teamId)) throw new NotFoundException("Team not found.");
    throw new ConflictException(`${state.teamNames.get(teamId)} is not in a pool.`);
  };
  const a = find(input.teamAId);
  const b = find(input.teamBId);
  if (a.poolId === b.poolId)
    throw new ConflictException(`${a.name} and ${b.name} are already in the same pool.`);

  const swapped: DrawState = {
    ...state,
    pools: state.pools.map((pool) => ({
      ...pool,
      teams: pool.teams.map((t) =>
        t.id === a.id
          ? { ...b, position: t.position }
          : t.id === b.id
            ? { ...a, position: t.position }
            : t,
      ),
    })),
  };
  const locked = state.lockedAt !== null;
  const affected = new Set([a.poolId, b.poolId]);
  const inAffected = (f: FixtureRow) => f.poolId !== null && affected.has(f.poolId);
  const oldFixtures = locked ? generate(state).filter(inAffected) : [];
  const newFixtures = locked ? generate(swapped).filter(inAffected) : [];
  const pair = (f: FixtureRow) => [f.homeTeamId, f.awayTeamId].sort().join("|");
  const oldPairs = new Set(oldFixtures.map(pair));
  const newPairs = new Set(newFixtures.map(pair));

  const existing = locked
    ? await tx.fixture.findMany({
        where: { ageGroupId, poolId: { in: [...affected] } },
        select: { id: true, code: true, homeTeamId: true, awayTeamId: true, referee: true },
      })
    : [];
  // Appointed matches that will not come back the same lose their referee (R2).
  const kept = new Map(newFixtures.map((f) => [f.code, f]));
  const refereesLost = existing.filter((f) => {
    if (!f.referee) return false;
    const next = kept.get(f.code);
    return !next || next.homeTeamId !== f.homeTeamId || next.awayTeamId !== f.awayTeamId;
  }).length;
  const usage = await fixtureUsage(
    tx,
    existing.map((f) => f.id),
  );
  const affectedWarnings = sameClubWarnings(swapped).filter(
    (w) => w.startsWith(`Pool ${a.poolName} `) || w.startsWith(`Pool ${b.poolName} `),
  );

  const preview: SwapPreview = {
    summary: `${a.name} moves from Pool ${a.poolName} to Pool ${b.poolName}, and ${b.name} from Pool ${b.poolName} to Pool ${a.poolName}.`,
    removed: describe(
      oldFixtures.filter((f) => !newPairs.has(pair(f))),
      state.teamNames,
    ),
    added: describe(
      newFixtures.filter((f) => !oldPairs.has(pair(f))),
      state.teamNames,
    ),
    scheduledAffected: usage.scheduled,
    resultsAffected: usage.results,
    warnings: [
      ...affectedWarnings,
      ...(refereesLost > 0
        ? [
            `${refereesLost} ${refereesLost === 1 ? "match loses its referee" : "matches lose their referee"} because ${refereesLost === 1 ? "its teams change" : "their teams change"}.`,
          ]
        : []),
    ],
  };
  return { a, b, locked, newFixtures, preview, sameClub: affectedWarnings };
}
