import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

function createAccount(email: string, password: string, name: string, role: "organiser" | "desk") {
  execFileSync(
    "node",
    ["dist/scripts/accounts.js", "create", "--email", email, "--name", name, "--role", role],
    {
      cwd: fileURLToPath(new URL("../apps/api", import.meta.url)),
      input: `${password}\n`,
      stdio: ["pipe", "inherit", "inherit"],
    },
  );
}

/**
 * Creates a fresh organiser and desk volunteer for this run with the real accounts script
 * (A1, A2), and hands the credentials to the tests through the environment. Each run uses
 * new emails, so runs never depend on each other's data.
 */
export default function globalSetup(): void {
  const run = randomUUID();
  const password = `e2e password ${randomUUID()}`;
  process.env.E2E_EMAIL = `e2e-${run}@example.test`;
  process.env.E2E_DESK_EMAIL = `e2e-desk-${run}@example.test`;
  process.env.E2E_PASSWORD = password;
  createAccount(process.env.E2E_EMAIL, password, "E2E Organiser", "organiser");
  createAccount(process.env.E2E_DESK_EMAIL, password, "E2E Desk", "desk");
}
