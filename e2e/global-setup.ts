import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

/**
 * Creates a fresh organiser for this run with the real accounts script (A1), and hands the
 * credentials to the tests through the environment. Each run uses a new email, so runs
 * never depend on each other's data.
 */
export default function globalSetup(): void {
  const email = `e2e-${randomUUID()}@example.test`;
  const password = `e2e password ${randomUUID()}`;
  execFileSync(
    "node",
    [
      "dist/scripts/accounts.js",
      "create",
      "--email",
      email,
      "--name",
      "E2E Organiser",
      "--role",
      "organiser",
    ],
    {
      cwd: fileURLToPath(new URL("../apps/api", import.meta.url)),
      input: `${password}\n`,
      stdio: ["pipe", "inherit", "inherit"],
    },
  );
  process.env.E2E_EMAIL = email;
  process.env.E2E_PASSWORD = password;
}
