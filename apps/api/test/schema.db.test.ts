import { afterAll, describe, expect, it } from "vitest";
import { PrismaService } from "../src/database/prisma.service.js";
import type { Prisma } from "../src/generated/prisma/client.js";

// Needs the local database (docker compose up -d) or DATABASE_URL in CI.
// Each test runs in a transaction that is always rolled back, so nothing is left behind.

const prisma = new PrismaService(process.env.DATABASE_URL ?? "");
afterAll(() => prisma.$disconnect());

class Rollback extends Error {}

async function inRollback(fn: (tx: Prisma.TransactionClient) => Promise<void>): Promise<void> {
  await expect(
    prisma.$transaction(async (tx) => {
      await fn(tx);
      throw new Rollback();
    }),
  ).rejects.toBeInstanceOf(Rollback);
}

/** An organiser with one tournament holding two age groups, each with Pool A and one team. */
async function seed(tx: Prisma.TransactionClient) {
  const organiser = await tx.user.create({
    data: { email: "schema-test@example.com", name: "Test", passwordHash: "x", role: "ORGANISER" },
  });
  const club = await tx.club.create({
    data: { organiserId: organiser.id, name: "Test FC", nameKey: "test fc" },
  });
  const tournament = await tx.tournament.create({
    data: {
      organiserId: organiser.id,
      name: "Test Cup",
      startDate: new Date("2027-01-16"),
      endDate: new Date("2027-01-17"),
    },
  });
  const makeAgeGroup = async (name: string) => {
    const ageGroup = await tx.ageGroup.create({ data: { tournamentId: tournament.id, name } });
    const pool = await tx.pool.create({ data: { ageGroupId: ageGroup.id, name: "A" } });
    const team = await tx.teamEntry.create({
      data: { ageGroupId: ageGroup.id, clubId: club.id, name: `Test FC ${name}` },
    });
    return { ageGroup, pool, team };
  };
  return { organiser, tournament, u9: await makeAgeGroup("U9"), u10: await makeAgeGroup("U10") };
}

describe("database schema rules", () => {
  it("places a team in a pool of its own age group", async () => {
    await inRollback(async (tx) => {
      const { u9 } = await seed(tx);
      const placement = await tx.poolPlacement.create({
        data: {
          teamEntryId: u9.team.id,
          ageGroupId: u9.ageGroup.id,
          poolId: u9.pool.id,
          position: 1,
        },
      });
      expect(placement.position).toBe(1);
    });
  });

  it("refuses a placement whose pool is in another age group (D3)", async () => {
    await inRollback(async (tx) => {
      const { u9, u10 } = await seed(tx);
      await expect(
        tx.$executeRaw`INSERT INTO pool_placements (team_entry_id, age_group_id, pool_id, updated_at)
          VALUES (${u9.team.id}::uuid, ${u9.ageGroup.id}::uuid, ${u10.pool.id}::uuid, now())`,
      ).rejects.toThrow(/foreign key/i);
    });
  });

  it("refuses a draw position outside 1 to 16 (one group holds 16; decision 0011)", async () => {
    await inRollback(async (tx) => {
      const { u9 } = await seed(tx);
      await expect(
        tx.poolPlacement.create({
          data: {
            teamEntryId: u9.team.id,
            ageGroupId: u9.ageGroup.id,
            poolId: u9.pool.id,
            position: 17,
          },
        }),
      ).rejects.toThrow(/pool_placements_position_check/);
    });
  });

  it("refuses a tournament that ends before it starts", async () => {
    await inRollback(async (tx) => {
      const { organiser } = await seed(tx);
      await expect(
        tx.tournament.create({
          data: {
            organiserId: organiser.id,
            name: "Backwards",
            startDate: new Date("2027-01-17"),
            endDate: new Date("2027-01-16"),
          },
        }),
      ).rejects.toThrow(/tournaments_dates_check/);
    });
  });

  it("refuses an email that is not lower-cased", async () => {
    await inRollback(async (tx) => {
      await expect(
        tx.user.create({
          data: { email: "Mixed@Example.com", name: "X", passwordHash: "x", role: "DESK" },
        }),
      ).rejects.toThrow(/users_email_lower_check/);
    });
  });

  it("refuses two clubs with the same name key for one organiser (C3)", async () => {
    await inRollback(async (tx) => {
      const { organiser } = await seed(tx);
      await expect(
        tx.club.create({
          data: { organiserId: organiser.id, name: "TEST  FC", nameKey: "test fc" },
        }),
      ).rejects.toThrow(/unique/i);
    });
  });

  it("refuses to delete a tournament that has audit entries (L1)", async () => {
    await inRollback(async (tx) => {
      const { organiser, tournament } = await seed(tx);
      await tx.auditEntry.create({
        data: {
          actorUserId: organiser.id,
          tournamentId: tournament.id,
          action: "tournament.create",
          entityType: "tournament",
          entityId: tournament.id,
        },
      });
      await expect(tx.tournament.delete({ where: { id: tournament.id } })).rejects.toThrow(
        /foreign key/i,
      );
    });
  });

  it("stores a pool fixture between two teams of the same age group (E1)", async () => {
    await inRollback(async (tx) => {
      const { u9 } = await seed(tx);
      const other = await tx.teamEntry.create({
        data: { ageGroupId: u9.ageGroup.id, clubId: u9.team.clubId, name: "Test FC U9 White" },
      });
      const fixture = await tx.fixture.create({
        data: {
          ageGroupId: u9.ageGroup.id,
          stage: "POOL",
          poolId: u9.pool.id,
          code: "A-R1-1",
          round: 1,
          sequence: 1,
          label: "Pool A, round 1",
          homeTeamId: u9.team.id,
          awayTeamId: other.id,
        },
      });
      expect(fixture.label).toBe("Pool A, round 1");
    });
  });

  it("refuses a fixture where a team plays itself", async () => {
    await inRollback(async (tx) => {
      const { u9 } = await seed(tx);
      await expect(
        tx.fixture.create({
          data: {
            ageGroupId: u9.ageGroup.id,
            stage: "POOL",
            poolId: u9.pool.id,
            code: "A-R1-1",
            round: 1,
            sequence: 1,
            label: "x",
            homeTeamId: u9.team.id,
            awayTeamId: u9.team.id,
          },
        }),
      ).rejects.toThrow(/fixtures_not_self_check/);
    });
  });

  it("refuses a fixture with a team from another age group", async () => {
    await inRollback(async (tx) => {
      const { u9, u10 } = await seed(tx);
      await expect(
        tx.fixture.create({
          data: {
            ageGroupId: u9.ageGroup.id,
            stage: "POOL",
            poolId: u9.pool.id,
            code: "A-R1-1",
            round: 1,
            sequence: 1,
            label: "x",
            homeTeamId: u9.team.id,
            awayTeamId: u10.team.id,
          },
        }),
      ).rejects.toThrow(/foreign key/i);
    });
  });

  it("keeps group fixtures in a pool and matches out of one (decision 0012)", async () => {
    await inRollback(async (tx) => {
      const { u9 } = await seed(tx);
      await expect(
        tx.fixture.create({
          data: {
            ageGroupId: u9.ageGroup.id,
            stage: "POOL",
            code: "A-R1-1",
            round: 1,
            sequence: 1,
            label: "x",
            homeTeamId: u9.team.id,
          },
        }),
      ).rejects.toThrow(/fixtures_pool_sides_check/);
    });
    await inRollback(async (tx) => {
      const { u9 } = await seed(tx);
      // A group fed by an earlier stage has no teams until they are known.
      const fed = await tx.fixture.create({
        data: {
          ageGroupId: u9.ageGroup.id,
          stage: "POOL",
          poolId: u9.pool.id,
          code: "A-R1-1",
          round: 1,
          sequence: 1,
          label: "Cup group, round 1",
        },
      });
      expect(fed.homeTeamId).toBeNull();
    });
  });

  it("deletes an age group with its fixtures in one go", async () => {
    await inRollback(async (tx) => {
      const { u9 } = await seed(tx);
      const other = await tx.teamEntry.create({
        data: { ageGroupId: u9.ageGroup.id, clubId: u9.team.clubId, name: "Test FC U9 White" },
      });
      await tx.fixture.create({
        data: {
          ageGroupId: u9.ageGroup.id,
          stage: "POOL",
          poolId: u9.pool.id,
          code: "A-R1-1",
          round: 1,
          sequence: 1,
          label: "Pool A, round 1",
          homeTeamId: u9.team.id,
          awayTeamId: other.id,
        },
      });
      await tx.ageGroup.delete({ where: { id: u9.ageGroup.id } });
      expect(await tx.fixture.count({ where: { ageGroupId: u9.ageGroup.id } })).toBe(0);
    });
  });

  describe("results (G3; decision 0007)", () => {
    async function fixtureIn(tx: Parameters<Parameters<typeof inRollback>[0]>[0]) {
      const { u9 } = await seed(tx);
      const other = await tx.teamEntry.create({
        data: { ageGroupId: u9.ageGroup.id, clubId: u9.team.clubId, name: "Test FC U9 White" },
      });
      const fixture = await tx.fixture.create({
        data: {
          ageGroupId: u9.ageGroup.id,
          stage: "POOL",
          poolId: u9.pool.id,
          code: "A-R1-1",
          round: 1,
          sequence: 1,
          label: "Pool A, round 1",
          homeTeamId: u9.team.id,
          awayTeamId: other.id,
        },
      });
      return { fixture, userId: u9.team.id };
    }
    const played = (fixtureId: string, enteredById: string) => ({
      fixtureId,
      outcome: "PLAYED" as const,
      homeGoals: 2,
      awayGoals: 1,
      enteredById,
    });

    it("keeps one current result per fixture", async () => {
      await inRollback(async (tx) => {
        const { fixture, userId } = await fixtureIn(tx);
        await tx.result.create({ data: played(fixture.id, userId) });
        await expect(tx.result.create({ data: played(fixture.id, userId) })).rejects.toThrow(
          /Unique constraint/i,
        );
      });
    });

    it("names the forfeiting side for a forfeit, and only then", async () => {
      await inRollback(async (tx) => {
        const { fixture, userId } = await fixtureIn(tx);
        await expect(
          tx.result.create({ data: { ...played(fixture.id, userId), outcome: "FORFEIT" } }),
        ).rejects.toThrow(/results_forfeit_check/);
      });
      await inRollback(async (tx) => {
        const { fixture, userId } = await fixtureIn(tx);
        await expect(
          tx.result.create({ data: { ...played(fixture.id, userId), forfeitedBy: "HOME" } }),
        ).rejects.toThrow(/results_forfeit_check/);
      });
    });

    it("refuses negative goals", async () => {
      await inRollback(async (tx) => {
        const { fixture, userId } = await fixtureIn(tx);
        await expect(
          tx.result.create({ data: { ...played(fixture.id, userId), homeGoals: -1 } }),
        ).rejects.toThrow(/results_goals_check/);
      });
    });

    it("keeps a penalty shoot-out consistent: both scores, not level, after a level match (G3)", async () => {
      const level = { homeGoals: 1, awayGoals: 1, decidedBy: "PENALTIES" as const };
      for (const bad of [
        { ...level, homePenalties: 4, awayPenalties: null },
        { ...level, homePenalties: 4, awayPenalties: 4 },
        {
          homeGoals: 2,
          awayGoals: 1,
          decidedBy: "PENALTIES" as const,
          homePenalties: 4,
          awayPenalties: 3,
        },
        { ...level, decidedBy: "NORMAL" as const, homePenalties: 4, awayPenalties: 3 },
        { ...level, homePenalties: null, awayPenalties: null },
      ]) {
        await inRollback(async (tx) => {
          const { fixture, userId } = await fixtureIn(tx);
          await expect(
            tx.result.create({ data: { ...played(fixture.id, userId), ...bad } }),
          ).rejects.toThrow(/results_penalties_check/);
        });
      }
      await inRollback(async (tx) => {
        const { fixture, userId } = await fixtureIn(tx);
        await tx.result.create({
          data: { ...played(fixture.id, userId), ...level, homePenalties: 4, awayPenalties: 3 },
        });
      });
    });
  });

  describe("bracket fixtures (decision 0008)", () => {
    it("have both sources or neither, no pool, and a code unique in the age group", async () => {
      await inRollback(async (tx) => {
        const { u9 } = await seed(tx);
        const bracket = {
          ageGroupId: u9.ageGroup.id,
          stage: "CUP" as const,
          round: 1,
          sequence: 25,
          label: "Cup QF1",
          code: "CUP-QF1",
          homeSource: "A1",
          awaySource: "B2",
        };
        await tx.fixture.create({ data: bracket });
        await expect(
          tx.fixture.create({
            data: { ...bracket, sequence: 26, code: "CUP-QF2", homeSource: null },
          }),
        ).rejects.toThrow(/fixtures_sources_check/);
      });
      await inRollback(async (tx) => {
        const { u9 } = await seed(tx);
        const bracket = {
          ageGroupId: u9.ageGroup.id,
          stage: "CUP" as const,
          round: 1,
          sequence: 25,
          label: "Cup QF1",
          code: "CUP-QF1",
          homeSource: "A1",
          awaySource: "B2",
        };
        await expect(
          tx.fixture.create({
            data: { ...bracket, sequence: 27, code: "CUP-QF3", poolId: u9.pool.id },
          }),
        ).rejects.toThrow(/fixtures_pool_sides_check/);
      });
      await inRollback(async (tx) => {
        const { u9 } = await seed(tx);
        await expect(
          tx.fixture
            .create({
              data: {
                ageGroupId: u9.ageGroup.id,
                stage: "CUP",
                round: 1,
                sequence: 25,
                label: "Cup QF1",
                code: "CUP-QF1",
                homeSource: "A1",
                awaySource: "B2",
              },
            })
            .then(() =>
              tx.fixture.create({
                data: {
                  ageGroupId: u9.ageGroup.id,
                  stage: "CUP",
                  round: 1,
                  sequence: 26,
                  label: "Cup QF1 again",
                  code: "CUP-QF1",
                  homeSource: "C1",
                  awaySource: "D2",
                },
              }),
            ),
        ).rejects.toThrow(/Unique constraint/i);
      });
    });
  });
});
