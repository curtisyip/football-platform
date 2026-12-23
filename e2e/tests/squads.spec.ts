import { expect, test } from "@playwright/test";
import { fullDraw, signIn, unique } from "./support.js";

test("the organiser adds a team manager, who signs in and adds a player shown on the public team page (A4, P1, P4)", async ({
  page,
}) => {
  await signIn(page);
  const { path, tournamentId } = await fullDraw(page, unique("E2E Squad Cup"));
  await page.goto(path);

  // The organiser opens the team's squad and adds a manager (A4).
  await page.getByRole("link", { name: "Players and managers of A1" }).click();
  await expect(page.getByRole("heading", { name: "A1", level: 1 })).toBeVisible();
  const managers = page.getByRole("region", { name: "Team managers" });
  const email = `e2e-manager-${Math.random().toString(36).slice(2, 10)}@example.test`;
  await managers.getByLabel("Manager's name").fill("E2E Manager");
  await managers.getByLabel("Manager's email").fill(email);
  await managers.getByRole("button", { name: "Add team manager" }).click();
  const password = (await managers.locator("code").textContent()) ?? "";
  expect(password).toMatch(/^[a-z2-9]{5}(-[a-z2-9]{5}){3}$/);

  // The manager signs in and sees only their team.
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "My teams" })).toBeVisible();
  await page.getByRole("link", { name: /^A1/ }).click();

  // P1: add a player.
  await page.getByRole("button", { name: "Add player" }).click();
  await page.getByLabel("Full name").fill("Ari Example");
  await page.getByLabel("Shirt number").fill("9");
  await page.getByLabel("Date of birth").fill("2017-03-04");
  await page.getByLabel("Passport number").fill("E2E123");
  await page.getByRole("button", { name: "Add player" }).last().click();
  const players = page.getByRole("region", { name: /^Players/ });
  await expect(players.getByText("Ari Example")).toBeVisible();
  await expect(players.getByText(/Passport E2E123/)).toBeVisible();

  // P4: the public team page shows the name and shirt number, never the passport.
  const teamId = page.url().split("/teams/")[1] ?? "";
  await page.goto(`/t/${tournamentId}/team/${teamId}`);
  const squad = page.getByRole("list").filter({ hasText: "Ari Example" });
  await expect(squad).toContainText("9");
  await expect(page.getByText("E2E123")).toHaveCount(0);
});
