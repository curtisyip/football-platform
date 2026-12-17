import { afterAll, describe, expect, it } from "vitest";
import { AccountsService } from "../src/accounts/accounts.service.js";
import { AuditService, PERSONAL_FIELDS_CHANGED } from "../src/audit/audit.service.js";
import { PrismaService } from "../src/database/prisma.service.js";
import type { Prisma } from "../src/generated/prisma/client.js";

// Needs the local database (docker compose up -d) or DATABASE_URL in CI.

const prisma = new PrismaService(process.env.DATABASE_URL ?? "");
const audit = new AuditService();
afterAll(() => prisma.$disconnect());

class Rollback extends Error {}

/** Runs `fn` in a transaction that is always rolled back. */
async function inRollback(fn: (tx: Prisma.TransactionClient) => Promise<void>): Promise<void> {
  await expect(
    prisma.$transaction(async (tx) => {
      await fn(tx);
      throw new Rollback();
    }),
  ).rejects.toBeInstanceOf(Rollback);
}

async function makeUser(tx: Prisma.TransactionClient) {
  return tx.user.create({
    data: {
      email: "audit-test@example.test",
      name: "Audit Test",
      passwordHash: "x",
      role: "ORGANISER",
    },
  });
}

describe("AuditService (L1, N8)", () => {
  it("records who, what, when, and before and after as plain JSON", async () => {
    await inRollback(async (tx) => {
      const user = await makeUser(tx);
      await audit.record(tx, {
        actor: { userId: user.id },
        action: "team.update",
        entityType: "team",
        entityId: user.id,
        before: { name: "Old FC", seed: 3, withdrawnAt: null },
        after: {
          name: "New FC",
          seed: 3,
          withdrawnAt: new Date("2027-01-16T09:00:00Z"),
          gone: undefined,
        },
      });
      const entry = await tx.auditEntry.findFirstOrThrow({ where: { actorUserId: user.id } });
      expect(entry).toMatchObject({
        actorUserId: user.id,
        actorLabel: null,
        tournamentId: null,
        action: "team.update",
        entityType: "team",
        entityId: user.id,
        before: { name: "Old FC", seed: 3, withdrawnAt: null },
        after: { name: "New FC", seed: 3, withdrawnAt: "2027-01-16T09:00:00.000Z" },
      });
      expect(Date.now() - entry.at.getTime()).toBeLessThan(60_000);
    });
  });

  it("names a script as the actor when there is no user", async () => {
    await inRollback(async (tx) => {
      const user = await makeUser(tx);
      await audit.record(tx, {
        actor: { script: "seed script" },
        action: "user.create",
        entityType: "user",
        entityId: user.id,
      });
      const entry = await tx.auditEntry.findFirstOrThrow({ where: { entityId: user.id } });
      expect(entry).toMatchObject({
        actorUserId: null,
        actorLabel: "seed script",
        before: null,
        after: null,
      });
    });
  });

  it("stores which personal fields changed, never their values (decision 0004 §7)", async () => {
    await inRollback(async (tx) => {
      const user = await makeUser(tx);
      await audit.record(tx, {
        actor: { userId: user.id },
        action: "team.update",
        entityType: "team",
        entityId: user.id,
        before: {
          name: "Eastern FC",
          contactName: "Alex",
          contactEmail: "alex@example.nz",
          contactPhone: null,
        },
        after: {
          name: "Eastern FC",
          contactName: "Alex",
          contactEmail: "jo@example.nz",
          contactPhone: "021 555 0100",
        },
        personalFields: ["contactName", "contactEmail", "contactPhone"],
      });
      const entry = await tx.auditEntry.findFirstOrThrow({ where: { actorUserId: user.id } });
      expect(entry.before).toEqual({ name: "Eastern FC" });
      expect(entry.after).toEqual({
        name: "Eastern FC",
        [PERSONAL_FIELDS_CHANGED]: ["contactEmail", "contactPhone"],
      });
      // Only the stored change is checked: a random id can itself contain "021".
      expect(JSON.stringify([entry.before, entry.after])).not.toMatch(/alex|jo@|021/);
    });
  });

  it("is saved with the change or not at all", async () => {
    const email = "audit-atomic@example.test";
    await expect(
      prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: { email, name: "Atomic", passwordHash: "x", role: "DESK" },
        });
        await audit.record(tx, {
          actor: { userId: user.id },
          action: "user.create",
          entityType: "user",
          entityId: user.id,
        });
        throw new Error("the change failed after auditing");
      }),
    ).rejects.toThrow("the change failed after auditing");
    expect(await prisma.user.count({ where: { email } })).toBe(0);
  });
});

describe("account changes are audited (A1, A2)", () => {
  const accounts = new AccountsService(prisma, audit);
  const email = `audit-account-${Date.now()}@example.test`;

  afterAll(async () => {
    const user = await prisma.user.findUnique({ where: { email } });
    if (user) {
      await prisma.auditEntry.deleteMany({ where: { entityId: user.id } });
      await prisma.user.delete({ where: { id: user.id } });
    }
  });

  it("logs account creation and password changes without personal data or hashes", async () => {
    const user = await accounts.create(
      { email, name: "Pat Organiser", role: "ORGANISER", password: "a long enough password" },
      { script: "accounts script" },
    );
    await accounts.setPassword(email, "another long enough password", {
      script: "accounts script",
    });

    const entries = await prisma.auditEntry.findMany({
      where: { entityId: user.id },
      orderBy: { seq: "asc" },
    });
    expect(entries.map((e) => [e.action, e.actorLabel])).toEqual([
      ["user.create", "accounts script"],
      ["user.set-password", "accounts script"],
    ]);
    expect(entries[0]?.after).toEqual({
      id: user.id,
      role: "ORGANISER",
      [PERSONAL_FIELDS_CHANGED]: ["email", "name"],
    });
    expect(entries[1]?.before).toBeNull();
    expect(entries[1]?.after).toBeNull();
    expect(JSON.stringify(entries.map((e) => [e.action, e.before, e.after]))).not.toMatch(
      /Pat|scrypt|audit-account/,
    );
  });
});
