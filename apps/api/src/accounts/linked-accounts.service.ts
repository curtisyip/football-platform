import { randomInt } from "node:crypto";
import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import type { AccountInput, UserRole } from "@football/schemas";
import { AuditService, type AuditActor } from "../audit/audit.service.js";
import type { Prisma } from "../generated/prisma/client.js";
import { hashPassword } from "./password.js";

type Tx = Prisma.TransactionClient;

/** Letters and digits that cannot be mistaken for each other when read out or copied. */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const ROLE_NAMES: Record<UserRole, string> = {
  ORGANISER: "an organiser",
  DESK: "a desk",
  TEAM_MANAGER: "a team manager",
  REFEREE: "a referee",
};
const USER_FIELDS = { id: true, email: true, name: true, role: true } as const;
const PERSONAL_FIELDS = ["email", "name"] as const;

/** A one-time password the organiser passes on: four groups of five, about 99 bits. */
export function generateAccountPassword(): string {
  const group = () =>
    Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return [group(), group(), group(), group()].join("-");
}

/** A password and its hash, made before a transaction: hashing takes a moment. */
export interface PreparedPassword {
  password: string;
  hash: string;
}

export async function preparePassword(): Promise<PreparedPassword> {
  const password = generateAccountPassword();
  return { password, hash: await hashPassword(password) };
}

/**
 * Accounts an organiser creates in the app for team managers and referees (A4;
 * decision 0018 §2). No email is sent: the organiser passes the password on.
 */
@Injectable()
export class LinkedAccountsService {
  constructor(private readonly audit: AuditService) {}

  /**
   * The account for this email if it exists with `role`, otherwise a new one. A new
   * account's password is returned once; an existing account's is never changed here.
   */
  async findOrCreate(
    tx: Tx,
    input: AccountInput,
    role: UserRole,
    prepared: PreparedPassword,
    actor: AuditActor,
  ): Promise<{ user: { id: string; name: string; email: string }; password: string | null }> {
    const existing = await tx.user.findUnique({
      where: { email: input.email },
      select: USER_FIELDS,
    });
    if (existing) {
      if (existing.role !== role) {
        throw new ConflictException(
          `${input.email} is already ${ROLE_NAMES[existing.role]} account. Use another email.`,
        );
      }
      return { user: existing, password: null };
    }
    const user = await tx.user.create({
      data: { email: input.email, name: input.name, role, passwordHash: prepared.hash },
      select: USER_FIELDS,
    });
    await this.audit.record(tx, {
      actor,
      action: "user.create",
      entityType: "user",
      entityId: user.id,
      after: user,
      personalFields: PERSONAL_FIELDS,
    });
    return { user, password: prepared.password };
  }

  /**
   * Which of these accounts the organiser may give a new password: those whose every
   * access is in the organiser's own tournaments, so no organiser can take over an
   * account another organiser relies on.
   */
  async resettable(tx: Tx, userIds: readonly string[], organiserId: string): Promise<Set<string>> {
    if (userIds.length === 0) return new Set();
    const elsewhere = await tx.user.findMany({
      where: {
        id: { in: [...userIds] },
        OR: [
          { role: { notIn: ["TEAM_MANAGER", "REFEREE"] } },
          {
            managedTeams: {
              some: {
                teamEntry: { ageGroup: { tournament: { organiserId: { not: organiserId } } } },
              },
            },
          },
          { refereeAccess: { some: { tournament: { organiserId: { not: organiserId } } } } },
        ],
      },
      select: { id: true },
    });
    const blocked = new Set(elsewhere.map((u) => u.id));
    return new Set(userIds.filter((id) => !blocked.has(id)));
  }

  /** Sets a new one-time password and signs the account out everywhere. */
  async resetPassword(
    tx: Tx,
    userId: string,
    organiserId: string,
    prepared: PreparedPassword,
    actor: AuditActor,
    tournamentId: string,
  ): Promise<string> {
    if (!(await this.resettable(tx, [userId], organiserId)).has(userId)) {
      throw new ConflictException(
        "This account is also used in another organiser's tournament, so only they or the developer can change its password.",
      );
    }
    const found = await tx.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!found) throw new NotFoundException("Account not found.");
    await tx.session.deleteMany({ where: { userId } });
    await tx.user.update({
      where: { id: userId },
      data: {
        passwordHash: prepared.hash,
        failedSignInCount: 0,
        failedSignInWindowFrom: null,
        lockedUntil: null,
      },
    });
    // No before/after: password hashes are never logged.
    await this.audit.record(tx, {
      actor,
      tournamentId,
      action: "user.set-password",
      entityType: "user",
      entityId: userId,
    });
    return prepared.password;
  }
}
