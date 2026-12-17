import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { emailSchema, newPasswordSchema, type CurrentUser, type UserRole } from "@football/schemas";
import { PrismaService } from "../database/prisma.service.js";
import { Prisma } from "../generated/prisma/client.js";
import { hashPassword } from "./password.js";

export interface NewAccount {
  email: string;
  name: string;
  role: UserRole;
  password: string;
}

/**
 * Accounts are created by hand with the accounts script (A1, A2; decision 0004 §1).
 * There is no sign-up or reset page.
 */
@Injectable()
export class AccountsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(account: NewAccount): Promise<CurrentUser> {
    const email = emailSchema.parse(account.email);
    const name = account.name.trim();
    if (!name) throw new Error("A name is required.");
    const passwordHash = await hashPassword(newPasswordSchema.parse(account.password));
    try {
      return await this.prisma.user.create({
        data: { email, name, role: account.role, passwordHash },
        select: { id: true, email: true, name: true, role: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException(`An account for ${email} already exists.`);
      }
      throw error;
    }
  }

  /** Sets a new password, clears any sign-in lock and signs the user out everywhere. */
  async setPassword(rawEmail: string, password: string): Promise<CurrentUser> {
    const email = emailSchema.parse(rawEmail);
    const passwordHash = await hashPassword(newPasswordSchema.parse(password));
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { email }, select: { id: true } });
      if (!user) throw new NotFoundException(`No account for ${email}.`);
      await tx.session.deleteMany({ where: { userId: user.id } });
      return tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          failedSignInCount: 0,
          failedSignInWindowFrom: null,
          lockedUntil: null,
        },
        select: { id: true, email: true, name: true, role: true },
      });
    });
  }
}
