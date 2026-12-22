import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { compareStandings, knockoutResultProblems, poolResultProblems } from "@football/engine";
import type {
  CurrentUser,
  DeskFixture,
  DeskView,
  Result,
  ResultChange,
  ResultPreview,
  ResultSaveInput,
  ResultSaveResponse,
} from "@football/schemas";
import { AuditService } from "../audit/audit.service.js";
import { isUniqueViolation } from "../common/prisma-errors.js";
import { PrismaService } from "../database/prisma.service.js";
import type { Prisma } from "../generated/prisma/client.js";
import { accessibleTournament, standingsRules } from "./access.js";
import {
  bracketDeskFixtures,
  cascadeOf,
  describeBracketChanges,
  describeClears,
  evaluate,
  groupName,
  loadAgeGroupState,
  resolved,
  resolvedRows,
  type AgeGroupState,
  type Scenario,
} from "./age-group-state.js";
import { DESK_FIXTURE_INCLUDE, loadDeskFixture, toDeskFixture, toResult } from "./desk-fixture.js";
import { poolResultOf } from "./pool-standings.js";

type Tx = Prisma.TransactionClient;
const FIXTURE_NOT_FOUND = "Match not found.";

/**
 * The score desk (G1 to G5; decision 0007): the fixture list, idempotent and versioned
 * result saves, correction previews and kick-off. Organisers and desk volunteers with
 * access to the tournament (A2).
 */
@Injectable()
export class ResultsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async deskView(user: CurrentUser, tournamentId: string): Promise<DeskView> {
    const t = await accessibleTournament(this.prisma, user, tournamentId);
    const [ageGroups, fixtures] = await Promise.all([
      this.prisma.ageGroup.findMany({
        where: { tournamentId, drawLockedAt: { not: null } },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        select: { id: true, name: true },
      }),
      this.prisma.fixture.findMany({
        where: { ageGroup: { tournamentId } },
        include: DESK_FIXTURE_INCLUDE,
        orderBy: [
          { ageGroup: { sortOrder: "asc" } },
          { ageGroup: { name: "asc" } },
          { sequence: "asc" },
        ],
      }),
    ]);
    // Bracket sides are resolved per age group from its standings and results.
    const rules = standingsRules(t);
    const bracket = new Map<string, DeskFixture>();
    for (const ageGroup of ageGroups) {
      const state = await loadAgeGroupState(this.prisma, ageGroup.id);
      for (const [id, f] of bracketDeskFixtures(state, rules)) bracket.set(id, f);
    }
    return {
      tournament: {
        id: t.id,
        name: t.name,
        forfeitGoals: t.forfeitGoals,
        poolShootOuts: t.poolShootOuts,
      },
      access: t.access,
      ageGroups,
      fixtures: fixtures.map((f) => bracket.get(f.id) ?? toDeskFixture(f)),
    };
  }

  /** Enter, correct or clear a result (G2, G4, G5). See decision 0007 §3 and §4. */
  async save(
    user: CurrentUser,
    tournamentId: string,
    fixtureId: string,
    input: ResultSaveInput,
  ): Promise<ResultSaveResponse> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const t = await accessibleTournament(tx, user, tournamentId);
        // Saves to one fixture run one at a time, so the key and version checks hold.
        await tx.$queryRaw`SELECT id FROM fixtures WHERE id = ${fixtureId}::uuid FOR UPDATE`;
        const fixture = await loadDeskFixture(tx, tournamentId, fixtureId);
        if (!fixture) throw new NotFoundException(FIXTURE_NOT_FOUND);

        const fingerprint = JSON.stringify({
          fixtureId,
          expectedVersion: input.expectedVersion,
          change: input.change,
          confirmClears: [...(input.confirmClears ?? [])].sort(),
        });
        const rules = standingsRules(t);
        const state = await loadAgeGroupState(tx, fixture.ageGroupId);
        const shown = () => this.shown(tx, tournamentId, fixtureId, rules);

        const prior = await tx.scoreSave.findUnique({ where: { key: input.saveKey } });
        if (prior) {
          if (prior.fixtureId !== fixtureId || prior.fingerprint !== fingerprint) {
            throw new ConflictException("This save key was already used for a different entry.");
          }
          // Already applied (the first reply was lost, or a double tap): nothing to do.
          return { fixture: await shown(), cleared: [], replayed: true };
        }
        if (fixture.resultVersion !== input.expectedVersion) {
          throw resultChanged(await shown());
        }

        const before = fixture.result ? toResult(fixture.result) : null;
        const planned = plan(state, fixture, input.change, t, rules);
        if (input.change.kind === "clear" && !before) {
          throw new ConflictException("This match has no result to clear.");
        }
        let version = fixture.resultVersion;
        const cleared: DeskFixture[] = [];
        if (!sameResult(before, planned.after)) {
          const cascade = cascadeOf(state, { rules }, planned.scenario);
          if (cascade.clearIds.length > 0) {
            if (t.access !== "organiser") {
              throw new ForbiddenException(
                "This correction changes knockout matches already played or under way. Only the organiser can confirm it.",
              );
            }
            const confirmed = new Set(input.confirmClears ?? []);
            if (cascade.clearIds.some((id) => !confirmed.has(id))) {
              const labels = describeClears(state, cascade.clearIds).map((c) => c.label);
              throw new ConflictException({
                message: `This correction also changes ${labels.join(", ")}. Preview it again and confirm.`,
                code: "bracket-changed",
              });
            }
          }
          version += 1;
          const recorded = planned.recordedTeams;
          await this.apply(tx, fixtureId, user.id, planned.after, version, recorded);
          await this.audit.record(tx, {
            actor: { userId: user.id },
            tournamentId,
            action: !before ? "result.enter" : planned.after ? "result.correct" : "result.clear",
            entityType: "fixture",
            entityId: fixtureId,
            before: { result: before, version: fixture.resultVersion },
            after: {
              result: planned.after,
              version,
              label: fixture.label,
              ...(recorded ? { teams: recorded.map((id) => state.teamNames.get(id) ?? id) } : {}),
            },
          });
          for (const id of cascade.clearIds) {
            await this.clearForCascade(tx, state, id, user.id, tournamentId, fixture.label);
          }
          for (const id of cascade.clearIds)
            cleared.push(await this.shown(tx, tournamentId, id, rules));
        }
        await tx.scoreSave.create({
          data: {
            key: input.saveKey,
            fixtureId,
            userId: user.id,
            fingerprint,
            resultVersion: version,
          },
        });
        return { fixture: await shown(), cleared, replayed: false };
      });
    } catch (error) {
      // The same key sent at the same moment for another fixture.
      if (isUniqueViolation(error)) {
        throw new ConflictException("This save key was already used for a different entry.");
      }
      throw error;
    }
  }

  /** How a correction would change the pool's standings, before applying it (G4). */
  async preview(
    user: CurrentUser,
    tournamentId: string,
    fixtureId: string,
    change: ResultChange,
  ): Promise<ResultPreview> {
    return this.prisma.$transaction(async (tx) => {
      const t = await accessibleTournament(tx, user, tournamentId);
      const fixture = await loadDeskFixture(tx, tournamentId, fixtureId);
      if (!fixture) throw new NotFoundException(FIXTURE_NOT_FOUND);
      const before = fixture.result ? toResult(fixture.result) : null;
      if (change.kind === "clear" && !before) {
        throw new ConflictException("This match has no result to clear.");
      }
      const rules = standingsRules(t);
      const state = await loadAgeGroupState(tx, fixture.ageGroupId);
      const planned = plan(state, fixture, change, t, rules);
      const cascade = cascadeOf(state, { rules }, planned.scenario);

      let poolName: string | null = null;
      let shownName: string | null = null;
      let standingsChanges: ResultPreview["standingsChanges"] = [];
      let completeBefore = true;
      let completeAfter = true;
      const pool = state.pools.find((p) => p.id === fixture.poolId);
      const tableBefore = pool && evaluate(state, { rules }).standings.get(pool.id);
      const tableAfter = pool && evaluate(state, planned.scenario).standings.get(pool.id);
      if (pool && tableBefore && tableAfter) {
        const diff = compareStandings(tableBefore, tableAfter);
        poolName = pool.name;
        shownName = groupName(state, pool.name);
        standingsChanges = diff.changes.map((c) => ({
          team: { id: c.teamId, name: state.teamNames.get(c.teamId) ?? "?" },
          before: c.before,
          after: c.after,
        }));
        completeBefore = diff.completeBefore;
        completeAfter = diff.completeAfter;
      }
      return {
        poolName,
        groupName: shownName,
        currentVersion: fixture.resultVersion,
        before,
        after: planned.after,
        standingsChanges,
        completeBefore,
        completeAfter,
        bracketChanges: describeBracketChanges(state, cascade.before, cascade.resolved),
        clears: describeClears(state, cascade.clearIds),
      };
    });
  }

  /** Mark a match as kicked off, or undo that (G3; decision 0007 §2). */
  async kickOff(
    user: CurrentUser,
    tournamentId: string,
    fixtureId: string,
    started: boolean,
  ): Promise<DeskFixture> {
    return this.prisma.$transaction(async (tx) => {
      const t = await accessibleTournament(tx, user, tournamentId);
      const rules = standingsRules(t);
      const fixture = await loadDeskFixture(tx, tournamentId, fixtureId);
      if (!fixture) throw new NotFoundException(FIXTURE_NOT_FOUND);
      if (fixture.result) throw new ConflictException("This match already has a result.");
      if (started && !hasStoredTeams(fixture)) {
        const now = await this.shown(tx, tournamentId, fixtureId, rules);
        if (!now.home.id || !now.away.id) throw teamsNotKnown(fixture.label);
      }
      if ((fixture.startedAt !== null) !== started) {
        const startedAt = started ? new Date() : null;
        await tx.fixture.update({ where: { id: fixtureId }, data: { startedAt } });
        await this.audit.record(tx, {
          actor: { userId: user.id },
          tournamentId,
          action: started ? "fixture.kick-off" : "fixture.kick-off-undo",
          entityType: "fixture",
          entityId: fixtureId,
          before: { startedAt: fixture.startedAt?.toISOString() ?? null },
          after: { startedAt: startedAt?.toISOString() ?? null, label: fixture.label },
        });
      }
      return this.shown(tx, tournamentId, fixtureId, rules);
    });
  }

  /** A fixture as the desk shows it now, with bracket sides resolved. */
  private async shown(
    tx: Tx,
    tournamentId: string,
    fixtureId: string,
    rules: Scenario["rules"],
  ): Promise<DeskFixture> {
    const row = await loadDeskFixture(tx, tournamentId, fixtureId);
    if (!row) throw new NotFoundException(FIXTURE_NOT_FOUND);
    if (hasStoredTeams(row)) return toDeskFixture(row);
    const state = await loadAgeGroupState(tx, row.ageGroupId);
    const f = bracketDeskFixtures(state, rules).get(fixtureId);
    if (!f) throw new NotFoundException(FIXTURE_NOT_FOUND);
    return f;
  }

  /** Clears a knockout result or kick-off that a correction overtook (decision 0008 §5). */
  private async clearForCascade(
    tx: Tx,
    state: AgeGroupState,
    fixtureId: string,
    userId: string,
    tournamentId: string,
    causeLabel: string,
  ) {
    const row = resolvedRows(state).find((f) => f.id === fixtureId);
    if (!row) return;
    const because = { label: row.label, because: `correction of ${causeLabel}` };
    if (row.result) {
      await tx.result.delete({ where: { fixtureId } });
      await tx.fixture.update({
        where: { id: fixtureId },
        data: { resultVersion: { increment: 1 }, startedAt: null },
      });
      await this.audit.record(tx, {
        actor: { userId },
        tournamentId,
        action: "result.clear",
        entityType: "fixture",
        entityId: fixtureId,
        before: { result: toResult(row.result), version: row.resultVersion },
        after: { result: null, version: row.resultVersion + 1, ...because },
      });
    } else if (row.startedAt) {
      await tx.fixture.update({ where: { id: fixtureId }, data: { startedAt: null } });
      await this.audit.record(tx, {
        actor: { userId },
        tournamentId,
        action: "fixture.kick-off-undo",
        entityType: "fixture",
        entityId: fixtureId,
        before: { startedAt: row.startedAt.toISOString() },
        after: { startedAt: null, ...because },
      });
    }
  }

  private async apply(
    tx: Tx,
    fixtureId: string,
    userId: string,
    result: Result | null,
    version: number,
    recordedTeams: readonly [string, string] | null,
  ) {
    if (result) {
      const data = {
        ...result,
        homeTeamId: recordedTeams?.[0] ?? null,
        awayTeamId: recordedTeams?.[1] ?? null,
        enteredById: userId,
      };
      await tx.result.upsert({
        where: { fixtureId },
        create: { fixtureId, ...data },
        update: data,
      });
    } else {
      await tx.result.delete({ where: { fixtureId } });
    }
    await tx.fixture.update({ where: { id: fixtureId }, data: { resultVersion: version } });
  }
}

/**
 * What a change does to one fixture: the result to store (null for clearing), the teams
 * it is entered for (knockouts), and the scenario for previews and cascade checks.
 * Refuses a change the stage does not allow.
 */
function plan(
  state: AgeGroupState,
  fixture: { id: string; stage: string; label: string; homeTeamId: string | null },
  change: ResultChange,
  tournament: { forfeitGoals: number; poolShootOuts: boolean },
  rules: Scenario["rules"],
): { after: Result | null; recordedTeams: [string, string] | null; scenario: Scenario } {
  const knockout = fixture.stage !== "POOL";
  const after = resultFor(change, tournament, knockout);
  // A match, or a game in a group fed by an earlier stage, records the teams it is for.
  let recordedTeams: [string, string] | null = null;
  if (after && (knockout || fixture.homeTeamId === null)) {
    const now = resolved(evaluate(state, { rules }));
    const row = resolvedRows(state).find((f) => f.id === fixture.id);
    const sides = now.get(row?.code ?? "");
    if (!sides?.homeTeamId || !sides.awayTeamId) throw teamsNotKnown(fixture.label);
    recordedTeams = [sides.homeTeamId, sides.awayTeamId];
  }
  if (!knockout) {
    return {
      after,
      recordedTeams,
      scenario: {
        rules,
        poolResult: {
          fixtureId: fixture.id,
          result: after ? poolResultOf(after) : null,
          ...(recordedTeams ? { teams: recordedTeams } : {}),
        },
      },
    };
  }
  return {
    after,
    recordedTeams,
    scenario: { rules, bracketResult: { fixtureId: fixture.id, result: after } },
  };
}

/** Whether a fixture's teams are stored (a game of a group filled by the draw). */
function hasStoredTeams(f: { stage: string; homeTeamId: string | null }): boolean {
  return f.stage === "POOL" && f.homeTeamId !== null;
}

/** The result a change asks for; null for clearing. A forfeit uses the forfeit score. */
function resultFor(
  change: ResultChange,
  { forfeitGoals, poolShootOuts }: { forfeitGoals: number; poolShootOuts: boolean },
  knockout: boolean,
): Result | null {
  switch (change.kind) {
    case "score": {
      const penalties = change.homePenalties != null || change.awayPenalties != null;
      let decidedBy = change.decidedBy ?? (knockout ? "NORMAL" : null);
      if (!knockout) {
        // A pool shoot-out is stored as decided on penalties (decision 0011 §4).
        const problems = poolResultProblems(
          {
            homeGoals: change.homeGoals,
            awayGoals: change.awayGoals,
            extraTime: change.decidedBy === "EXTRA_TIME",
            homePenalties: change.homePenalties ?? null,
            awayPenalties: change.awayPenalties ?? null,
          },
          poolShootOuts,
        );
        if (problems.length === 0 && change.decidedBy && !poolShootOuts) {
          problems.push("Extra time and penalties are recorded only in knockout matches.");
        }
        if (problems.length > 0) throw new BadRequestException(problems.join(" "));
        decidedBy = penalties ? "PENALTIES" : null;
      } else {
        const problems = knockoutResultProblems({
          outcome: "played",
          homeGoals: change.homeGoals,
          awayGoals: change.awayGoals,
          decidedBy:
            decidedBy === "PENALTIES"
              ? "penalties"
              : decidedBy === "EXTRA_TIME"
                ? "extra-time"
                : "normal",
          homePenalties: change.homePenalties ?? null,
          awayPenalties: change.awayPenalties ?? null,
        });
        if (problems.length > 0) throw new BadRequestException(problems.join(" "));
      }
      return {
        outcome: "PLAYED",
        forfeitedBy: null,
        homeGoals: change.homeGoals,
        awayGoals: change.awayGoals,
        decidedBy,
        homePenalties: change.homePenalties ?? null,
        awayPenalties: change.awayPenalties ?? null,
      };
    }
    case "forfeit":
      return {
        outcome: "FORFEIT",
        forfeitedBy: change.forfeitedBy,
        homeGoals: change.forfeitedBy === "HOME" ? 0 : forfeitGoals,
        awayGoals: change.forfeitedBy === "AWAY" ? 0 : forfeitGoals,
        decidedBy: null,
        homePenalties: null,
        awayPenalties: null,
      };
    case "clear":
      return null;
  }
}

function teamsNotKnown(label: string): ConflictException {
  return new ConflictException(
    `The teams for ${label} are not known yet. Enter the results that decide them first.`,
  );
}

function sameResult(a: Result | null, b: Result | null): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function resultChanged(fixture: DeskFixture): ConflictException {
  const now = fixture.result
    ? `It now shows ${fixture.home.name} ${fixture.result.homeGoals}-${fixture.result.awayGoals} ${fixture.away.name}.`
    : "Its result has been cleared.";
  return new ConflictException({
    message: `This match was changed while you were entering it. ${now} Check it, then enter your score again if it is still needed.`,
    code: "result-changed",
    fixture,
  });
}
