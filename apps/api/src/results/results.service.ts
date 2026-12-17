import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { compareStandings } from "@football/engine";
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
import { DESK_FIXTURE_INCLUDE, loadDeskFixture, toDeskFixture, toResult } from "./desk-fixture.js";
import { loadPool, standingsOf, teamNames } from "./pool-standings.js";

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
    return {
      tournament: { id: t.id, name: t.name, forfeitGoals: t.forfeitGoals },
      access: t.access,
      ageGroups,
      fixtures: fixtures.map(toDeskFixture),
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
        });
        const prior = await tx.scoreSave.findUnique({ where: { key: input.saveKey } });
        if (prior) {
          if (prior.fixtureId !== fixtureId || prior.fingerprint !== fingerprint) {
            throw new ConflictException("This save key was already used for a different entry.");
          }
          // Already applied (the first reply was lost, or a double tap): nothing to do.
          return { fixture: toDeskFixture(fixture), replayed: true };
        }
        if (fixture.resultVersion !== input.expectedVersion) {
          throw resultChanged(toDeskFixture(fixture));
        }

        const before = fixture.result ? toResult(fixture.result) : null;
        const after = resultFor(input.change, t.forfeitGoals);
        if (input.change.kind === "clear" && !before) {
          throw new ConflictException("This match has no result to clear.");
        }
        let version = fixture.resultVersion;
        if (!sameResult(before, after)) {
          version += 1;
          await this.apply(tx, fixtureId, user.id, after, version);
          await this.audit.record(tx, {
            actor: { userId: user.id },
            tournamentId,
            action: !before ? "result.enter" : after ? "result.correct" : "result.clear",
            entityType: "fixture",
            entityId: fixtureId,
            before: { result: before, version: fixture.resultVersion },
            after: { result: after, version, label: fixture.label },
          });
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
        const saved = await loadDeskFixture(tx, tournamentId, fixtureId);
        if (!saved) throw new NotFoundException(FIXTURE_NOT_FOUND);
        return { fixture: toDeskFixture(saved), replayed: false };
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
      if (!fixture?.poolId) throw new NotFoundException(FIXTURE_NOT_FOUND);
      const before = fixture.result ? toResult(fixture.result) : null;
      if (change.kind === "clear" && !before) {
        throw new ConflictException("This match has no result to clear.");
      }
      const after = resultFor(change, t.forfeitGoals);
      const pool = await loadPool(tx, fixture.poolId);
      const rules = standingsRules(t);
      const diff = compareStandings(
        standingsOf(pool, rules),
        standingsOf(pool, rules, { override: { fixtureId, result: after } }),
      );
      const names = teamNames(pool);
      return {
        poolName: pool.name,
        currentVersion: fixture.resultVersion,
        before,
        after,
        standingsChanges: diff.changes.map((c) => ({
          team: { id: c.teamId, name: names.get(c.teamId)?.name ?? "?" },
          before: c.before,
          after: c.after,
        })),
        completeBefore: diff.completeBefore,
        completeAfter: diff.completeAfter,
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
      await accessibleTournament(tx, user, tournamentId);
      const fixture = await loadDeskFixture(tx, tournamentId, fixtureId);
      if (!fixture) throw new NotFoundException(FIXTURE_NOT_FOUND);
      if (fixture.result) throw new ConflictException("This match already has a result.");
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
      const after = await loadDeskFixture(tx, tournamentId, fixtureId);
      if (!after) throw new NotFoundException(FIXTURE_NOT_FOUND);
      return toDeskFixture(after);
    });
  }

  private async apply(
    tx: Tx,
    fixtureId: string,
    userId: string,
    result: Result | null,
    version: number,
  ) {
    if (result) {
      const data = { ...result, enteredById: userId };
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

/** The result a change asks for; null for clearing. A forfeit uses the forfeit score. */
function resultFor(change: ResultChange, forfeitGoals: number): Result | null {
  switch (change.kind) {
    case "score":
      return {
        outcome: "PLAYED",
        forfeitedBy: null,
        homeGoals: change.homeGoals,
        awayGoals: change.awayGoals,
      };
    case "forfeit":
      return {
        outcome: "FORFEIT",
        forfeitedBy: change.forfeitedBy,
        homeGoals: change.forfeitedBy === "HOME" ? 0 : forfeitGoals,
        awayGoals: change.forfeitedBy === "AWAY" ? 0 : forfeitGoals,
      };
    case "clear":
      return null;
  }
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
