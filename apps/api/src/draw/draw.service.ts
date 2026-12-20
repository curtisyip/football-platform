import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import {
  drawLockProblems,
  findSameClubInPools,
  generatePoolFixtures,
  getFormat,
  sameClubMessage,
  type GeneratedFixture,
} from "@football/engine";
import type {
  AgeGroupChangeResult,
  CurrentUser,
  LockPreview,
  PairingPreview,
  SwapInput,
  SwapPreview,
} from "@football/schemas";
import { AgeGroupsService } from "../age-groups/age-groups.service.js";
import { PrismaService } from "../database/prisma.service.js";
import { bracketRow, bracketTemplates, describeBracket } from "./bracket-rows.js";
import type { Prisma } from "../generated/prisma/client.js";

type Tx = Prisma.TransactionClient;

/** What the draw looks like now: pools in order, with their confirmed teams by position. */
interface DrawState {
  ageGroupId: string;
  name: string;
  format: string;
  lockedAt: Date | null;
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
    return {
      ready: problems.length === 0,
      problems,
      warnings: sameClubWarnings(state),
      fixtures:
        problems.length === 0
          ? [
              ...describe(generate(state), state.teamNames),
              ...describeBracket(await this.bracketFor(state, generate(state).length)),
            ]
          : [],
    };
  }

  lock(user: CurrentUser, tournamentId: string, ageGroupId: string): Promise<AgeGroupChangeResult> {
    return this.ageGroups.change(user, tournamentId, ageGroupId, "", async (tx) => {
      const state = await loadDraw(tx, ageGroupId);
      const problems = lockProblems(state);
      if (problems.length > 0)
        throw new ConflictException(`The draw cannot be locked yet. ${problems.join(" ")}`);
      const pool = generate(state);
      const bracket = await this.bracketFor(state, pool.length, tx);
      const fixtures = [
        ...pool.map((f) => toRow(ageGroupId, f)),
        ...bracket.map((f) => bracketRow(ageGroupId, f)),
      ];
      await tx.fixture.createMany({ data: fixtures });
      await tx.ageGroup.update({ where: { id: ageGroupId }, data: { drawLockedAt: new Date() } });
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
            },
          },
        ],
        warnings: sameClubWarnings(state).map((message) => ({
          code: "same-club-in-pool" as const,
          message,
        })),
      };
    });
  }

  /** The age group's knockout fixtures, numbered after its pool fixtures. */
  private async bracketFor(state: DrawState, poolFixtures: number, db: Tx = this.prisma) {
    const ageGroup = await db.ageGroup.findUniqueOrThrow({
      where: { id: state.ageGroupId },
      select: { tournament: { select: { cupSeeding: true, plateSeeding: true } } },
    });
    const groupSize = state.pools[0]?.teams.length ?? 0;
    return bracketTemplates(state.format, ageGroup.tournament, poolFixtures + 1, groupSize);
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
          "The draw cannot be unlocked because some matches have kicked off or have a result.",
        );
      }
      await tx.fixture.deleteMany({ where: { ageGroupId } });
      // Teams withdrawn after lock kept their place; unlocked, they leave their pool as
      // a withdrawal before lock would (decision 0005 §5).
      const freed = await tx.poolPlacement.deleteMany({
        where: { ageGroupId, teamEntry: { status: "WITHDRAWN" } },
      });
      await tx.ageGroup.update({ where: { id: ageGroupId }, data: { drawLockedAt: null } });
      return {
        entries: [
          {
            action: "draw.unlock",
            entityType: "age-group",
            entityId: ageGroupId,
            before: { locked: true, fixtures: fixtures.length },
            after: { locked: false, fixtures: 0, withdrawnTeamsRemovedFromPools: freed.count },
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
          "Some matches in these pools have kicked off or have a result. Clear them before swapping teams.",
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
      if (plan.locked) {
        await tx.fixture.deleteMany({
          where: { ageGroupId, poolId: { in: [a.poolId, b.poolId] } },
        });
        await tx.fixture.createMany({ data: plan.newFixtures.map((f) => toRow(ageGroupId, f)) });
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
            },
          },
        ],
        warnings: plan.preview.warnings.map((message) => ({
          code: "same-club-in-pool" as const,
          message,
        })),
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
    },
  });
  const counted = row.drawLockedAt
    ? row.teamEntries // after lock, withdrawn teams keep their place (decision 0005 §5)
    : row.teamEntries.filter((t) => t.status === "CONFIRMED");
  return {
    ageGroupId,
    name: row.name,
    format: row.format,
    lockedAt: row.drawLockedAt,
    pools: row.pools.map((pool) => ({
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
    })),
    unplaced: counted.filter((t) => t.status === "CONFIRMED" && !t.placement).length,
    teamNames: new Map(row.teamEntries.map((t) => [t.id, t.name])),
  };
}

function lockProblems(state: DrawState): string[] {
  if (state.lockedAt) return [`The ${state.name} draw is already locked.`];
  return drawLockProblems(
    state.pools.map((p) => ({ poolName: p.name, teamCount: p.teams.length })),
    getFormat(state.format).poolSize,
    state.unplaced,
  );
}

function generate(state: DrawState): GeneratedFixture[] {
  return generatePoolFixtures(
    state.pools.map((p) => ({
      poolId: p.id,
      poolName: p.name,
      teams: p.teams.map((t) => ({ teamId: t.id, position: t.position })),
    })),
  );
}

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

function describe(
  fixtures: readonly GeneratedFixture[],
  names: Map<string, string>,
): PairingPreview[] {
  return fixtures.map((f) => ({
    label: f.label,
    home: names.get(f.homeTeamId) ?? "?",
    away: names.get(f.awayTeamId) ?? "?",
  }));
}

function toRow(ageGroupId: string, f: GeneratedFixture) {
  return {
    ageGroupId,
    stage: "POOL" as const,
    poolId: f.poolId,
    round: f.round,
    sequence: f.sequence,
    label: f.label,
    homeTeamId: f.homeTeamId,
    awayTeamId: f.awayTeamId,
  };
}

/**
 * How many of these fixtures have a time or a result. Results and kick-off count from
 * Phase 4; times arrive with scheduling (C7, Phases 7 and 9), which must extend this one
 * function. It guards both unlocking and swapping (decision 0005 §3, §4).
 */
async function fixtureUsage(
  tx: Tx,
  fixtureIds: string[],
): Promise<{ scheduled: number; results: number }> {
  if (fixtureIds.length === 0) return { scheduled: 0, results: 0 };
  // Kicked off counts as used: the match is under way (decision 0007 §7).
  // One after another: a transaction has one connection (pg 9 refuses parallel queries).
  const results = await tx.result.count({ where: { fixtureId: { in: fixtureIds } } });
  const started = await tx.fixture.count({
    where: { id: { in: fixtureIds }, startedAt: { not: null } },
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
  const oldFixtures = locked ? generate(state).filter((f) => affected.has(f.poolId)) : [];
  const newFixtures = locked ? generate(swapped).filter((f) => affected.has(f.poolId)) : [];
  const pair = (f: GeneratedFixture) => [f.homeTeamId, f.awayTeamId].sort().join("|");
  const oldPairs = new Set(oldFixtures.map(pair));
  const newPairs = new Set(newFixtures.map(pair));

  const existing = locked
    ? await tx.fixture.findMany({
        where: { ageGroupId, poolId: { in: [...affected] } },
        select: { id: true },
      })
    : [];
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
    warnings: affectedWarnings,
  };
  return { a, b, locked, newFixtures, preview };
}
