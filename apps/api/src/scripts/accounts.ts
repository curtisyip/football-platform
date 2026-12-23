/**
 * Create accounts and set passwords by hand (A1, A2; decision 0004 §1).
 *
 *   pnpm --filter @football/api build
 *   pnpm --filter @football/api user:create --email sam@example.nz --name "Sam" --role organiser
 *   pnpm --filter @football/api user:set-password --email sam@example.nz
 *
 * The password is asked for twice without echo. When stdin is not a terminal, the first
 * line of stdin is used instead (for scripts and tests).
 */
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { userRoleSchema } from "@football/schemas";
import { AccountsModule } from "../accounts/accounts.module.js";
import { AccountsService } from "../accounts/accounts.service.js";
import { AuditModule } from "../audit/audit.module.js";
import { DatabaseModule } from "../database/database.module.js";

@Module({ imports: [DatabaseModule, AuditModule, AccountsModule] })
class AccountsScriptModule {}

const USAGE = `Usage:
  accounts create --email <email> --name <name> --role organiser|desk|team_manager|referee
  accounts set-password --email <email>`;

async function main(): Promise<void> {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { email: { type: "string" }, name: { type: "string" }, role: { type: "string" } },
  });
  const command = positionals[0];
  if (!values.email || (command !== "create" && command !== "set-password")) {
    throw new UsageError(USAGE);
  }

  let role;
  if (command === "create") {
    if (!values.name || !values.role) throw new UsageError(USAGE);
    const parsed = userRoleSchema.safeParse(values.role.toUpperCase());
    if (!parsed.success)
      throw new UsageError("--role must be organiser, desk, team_manager or referee.");
    role = parsed.data;
  }

  const password = await readNewPassword();
  const app = await NestFactory.createApplicationContext(AccountsScriptModule, {
    logger: ["error"],
  });
  try {
    const accounts = app.get(AccountsService);
    if (command === "create" && role && values.name) {
      const user = await accounts.create(
        {
          email: values.email,
          name: values.name,
          role,
          password,
        },
        SCRIPT_ACTOR,
      );
      console.log(`Created ${user.role.toLowerCase()} account for ${user.email}.`);
    } else {
      const user = await accounts.setPassword(values.email, password, SCRIPT_ACTOR);
      console.log(`Password set for ${user.email}. Their sessions were signed out.`);
    }
  } finally {
    await app.close();
  }
}

const SCRIPT_ACTOR = { script: "accounts script" };

class UsageError extends Error {}

async function readNewPassword(): Promise<string> {
  if (!process.stdin.isTTY) {
    let input = "";
    for await (const chunk of process.stdin) input += String(chunk);
    return input.split(/\r?\n/)[0] ?? "";
  }
  const first = await promptHidden("Password (15 to 128 characters): ");
  const second = await promptHidden("Same password again: ");
  if (first !== second) throw new UsageError("The passwords did not match.");
  return first;
}

function promptHidden(question: string): Promise<string> {
  const { stdin, stdout } = process;
  stdout.write(question);
  stdin.setRawMode(true);
  stdin.setEncoding("utf8");
  stdin.resume();
  return new Promise((resolve, reject) => {
    let value = "";
    const finish = (error?: Error) => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") return finish();
        if (char === "\u0003") return finish(new UsageError("Cancelled."));
        if (char === "\u007f" || char === "\b") value = value.slice(0, -1);
        else value += char;
      }
    };
    stdin.on("data", onData);
  });
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  // ZodError messages are JSON; show the first issue plainly.
  const zodIssue = /"message":\s*"([^"]+)"/.exec(message)?.[1];
  console.error(zodIssue ?? message);
  process.exitCode = 1;
});
