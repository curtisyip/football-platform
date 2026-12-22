import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import type { AgeGroupBracket, AgeGroupStandings, CurrentUser } from "@football/schemas";
import { AuditService } from "../audit/audit.service.js";
import { PrismaService } from "../database/prisma.service.js";
import { accessibleTournament, assertOrganiserAccess, standingsRules } from "./access.js";
import {
  assertBracketUntouched,
  bracketView,
  evaluate,
  groupName,
  loadAgeGroupState,
  poolTables,
} from "./age-group-state.js";
import { loadPool, tieSetKey } from "./pool-standings.js";

/** Pool standings (H1) and the organiser's tie decisions (H2; decision 0007 §6). */
@Injectable()
export class StandingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async forAgeGroup(
    user: CurrentUser,
    tournamentId: string,
    ageGroupId: string,
  ): Promise<AgeGroupStandings> {
    return this.prisma.$transaction(async (tx) => {
      const t = await accessibleTournament(tx, user, tournamentId);
      const pools = await tx.pool.findMany({
        where: { ageGroupId, ageGroup: { tournamentId } },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        select: { id: true },
      });
      if (pools.length === 0) {
        const exists = await tx.ageGroup.count({ where: { id: ageGroupId, tournamentId } });
        if (!exists) throw new NotFoundException("Age group not found.");
      }
      const rules = standingsRules(t);
      const state = await loadAgeGroupState(tx, ageGroupId);
      return { ageGroupId, pools: poolTables(state, { rules }) };
    });
  }

  /** The Cup and Plate with sides resolved now, and final placings (E2, E3). */
  async bracketFor(
    user: CurrentUser,
    tournamentId: string,
    ageGroupId: string,
  ): Promise<AgeGroupBracket> {
    return this.prisma.$transaction(async (tx) => {
      const t = await accessibleTournament(tx, user, tournamentId);
      const exists = await tx.ageGroup.count({ where: { id: ageGroupId, tournamentId } });
      if (!exists) throw new NotFoundException("Age group not found.");
      return bracketView(await loadAgeGroupState(tx, ageGroupId), standingsRules(t));
    });
  }

  /** Records the order of a tie no rule could break, once the pool is complete (H2). */
  async decideTie(
    user: CurrentUser,
    tournamentId: string,
    ageGroupId: string,
    poolId: string,
    order: string[],
  ): Promise<AgeGroupStandings> {
    await this.prisma.$transaction(async (tx) => {
      const t = await accessibleTournament(tx, user, tournamentId);
      assertOrganiserAccess(t.access);
      const found = await tx.pool.count({
        where: { id: poolId, ageGroupId, ageGroup: { tournamentId } },
      });
      if (!found) throw new NotFoundException("Pool not found.");
      const pool = await loadPool(tx, poolId);
      const setKey = tieSetKey(order);
      const state = await loadAgeGroupState(tx, ageGroupId);
      const ignoring = { poolId, setKey, order: [] as string[] };
      const standings = evaluate(state, {
        rules: standingsRules(t),
        decision: ignoring,
      }).standings.get(poolId);
      const name = groupName(state, pool.name);
      if (!standings?.complete) {
        throw new ConflictException(
          `${name} is not finished yet. Ties are decided once every match has a result.`,
        );
      }
      if (!standings.unresolvedTies.some((tie) => tieSetKey(tie) === setKey)) {
        throw new ConflictException(
          "Those teams are not level after every tiebreaker. Refresh the standings.",
        );
      }
      const rules = standingsRules(t);
      const ageGroup = await tx.ageGroup.findUniqueOrThrow({ where: { id: ageGroupId } });
      assertBracketUntouched(
        state,
        { rules },
        { rules, decision: { poolId, setKey, order } },
        ageGroup.name,
      );
      const previous = pool.tieDecisions.find((d) => d.setKey === setKey);
      await tx.tieDecision.upsert({
        where: { poolId_setKey: { poolId, setKey } },
        create: { poolId, setKey, teamIds: order, decidedById: user.id },
        update: { teamIds: order, decidedById: user.id },
      });
      const named = (ids: string[]) => ids.map((id) => state.teamNames.get(id) ?? id);
      await this.audit.record(tx, {
        actor: { userId: user.id },
        tournamentId,
        action: "standings.tie-decision",
        entityType: "pool",
        entityId: poolId,
        before: { order: previous ? named(previous.teamIds) : null },
        after: { pool: pool.name, order: named(order) },
      });
    });
    return this.forAgeGroup(user, tournamentId, ageGroupId);
  }
}
