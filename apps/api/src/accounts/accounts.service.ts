import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { emailSchema, newPasswordSchema, type CurrentUser, type UserRole } from "@football/schemas";
import { AuditService, type AuditActor } from "../audit/audit.service.js";
import { PrismaService } from "../database/prisma.service.js";
import { Prisma } from "../generated/prisma/client.js";
import { hashPassword } from "./password.js";

export interface NewAccount {
  email: string;
  name: string;
  role: UserRole;
  password: string;
}

const USER_FIELDS = { id: true, email: true, name: true, role: true } as const;
/** A user's name and email are personal data: audited as "changed", never by value. */
const PERSONAL_FIELDS = ["email", "name"] as const;

/**
 * Accounts are created by hand with the accounts script (A1, A2; decision 0004 §1).
 * There is no sign-up or reset page. Both changes are audit-logged (decision 0004 §7).
 */
@Injectable()
export class AccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async create(account: NewAccount, actor: AuditActor): Promise<CurrentUser> {
    const email = emailSchema.parse(account.email);
    const name = account.name.trim();
    if (!name) throw new Error("A name is required.");
    const passwordHash = await hashPassword(newPasswordSchema.parse(account.password));
    try {
      return await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: { email, name, role: account.role, passwordHash },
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
        return user;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException(`An account for ${email} already exists.`);
      }
      throw error;
    }
  }

  /** Sets a new password, clears any sign-in lock and signs the user out everywhere. */
  async setPassword(rawEmail: string, password: string, actor: AuditActor): Promise<CurrentUser> {
    const email = emailSchema.parse(rawEmail);
    const passwordHash = await hashPassword(newPasswordSchema.parse(password));
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({ where: { email }, select: { id: true } });
      if (!existing) throw new NotFoundException(`No account for ${email}.`);
      await tx.session.deleteMany({ where: { userId: existing.id } });
      const user = await tx.user.update({
        where: { id: existing.id },
        data: {
          passwordHash,
          failedSignInCount: 0,
          failedSignInWindowFrom: null,
          lockedUntil: null,
        },
        select: USER_FIELDS,
      });
      // No before/after: password hashes are never logged.
      await this.audit.record(tx, {
        actor,
        action: "user.set-password",
        entityType: "user",
        entityId: user.id,
      });
      return user;
    });
  }
}
