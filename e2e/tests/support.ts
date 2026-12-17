import { expect, type Page } from "@playwright/test";

export function credentials() {
  const email = process.env.E2E_EMAIL;
  const password = process.env.E2E_PASSWORD;
  if (!email || !password) throw new Error("global-setup did not create the e2e organiser");
  return { email, password };
}

export async function signIn(page: Page): Promise<void> {
  const { email, password } = credentials();
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Tournaments" })).toBeVisible();
}

/** A name unique to this test run, so parallel tests never collide. */
export function unique(prefix: string): string {
  return `${prefix} ${Math.random().toString(36).slice(2, 8)}`;
}
