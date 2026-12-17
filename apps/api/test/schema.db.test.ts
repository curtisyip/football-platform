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

  it("refuses a draw position outside 1 to 4", async () => {
    await inRollback(async (tx) => {
      const { u9 } = await seed(tx);
      await expect(
        tx.poolPlacement.create({
          data: {
            teamEntryId: u9.team.id,
            ageGroupId: u9.ageGroup.id,
            poolId: u9.pool.id,
            position: 5,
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
});
