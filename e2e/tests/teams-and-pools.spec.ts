import { expect, test } from "@playwright/test";
import { signIn, unique } from "./support.js";

test("create a tournament and age group, add teams, and place them in pools (B1, B2, C2, C3, D3, D6)", async ({
  page,
}, testInfo) => {
  await signIn(page);
  const tournament = unique("E2E Cup");

  // Tournament (B1)
  await page.getByRole("link", { name: "New tournament" }).click();
  await page.getByLabel("Tournament name").fill(tournament);
  await page.getByLabel("First day").fill("2027-01-16");
  await page.getByLabel("Last day").fill("2027-01-17");
  await page.getByRole("button", { name: "Create tournament" }).click();
  await expect(page.getByRole("heading", { name: tournament })).toBeVisible();

  // Age group with Pools A to D (B2)
  await page.getByRole("button", { name: "Add age group" }).click();
  await page.getByLabel("Name, e.g. U10").fill("U10");
  await page.getByRole("button", { name: "Add age group" }).click();
  await expect(page.getByText(/0 of 16 teams · Pools A, B, C, D/)).toBeVisible();
  await page.getByRole("link", { name: "U10" }).click();
  await expect(page.getByRole("heading", { name: "U10", level: 1 })).toBeVisible();

  // First team creates its club (C2, C3)
  const teams = page.getByRole("region", { name: /^Teams/ });
  await teams.getByRole("button", { name: "Add team" }).click();
  await page.getByLabel("Team name").fill("Harbourside U10");
  await page.getByLabel("Club").fill("Harbourside AFC");
  await page.getByLabel("Seed (optional)").fill("1");
  await page.getByRole("button", { name: "Add team", exact: true }).last().click();
  await expect(teams.getByText("Harbourside U10")).toBeVisible();

  // A similar club name is flagged while typing; taking the suggestion reuses the club (C3)
  await teams.getByRole("button", { name: "Add team" }).click();
  await page.getByLabel("Team name").fill("Harbourside White U10");
  await page.getByLabel("Club").fill("Harbourside A.F.C.");
  await expect(page.getByText("Looks like existing club")).toBeVisible();
  await page.getByRole("button", { name: "Use Harbourside AFC" }).click();
  await page.getByRole("button", { name: "Add team", exact: true }).last().click();
  await expect(teams.getByText("Harbourside White U10")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Teams (2 of 16)" })).toBeVisible();

  // Place both in Pool A: allowed, with a same-club warning (D3, D6, rule 6)
  await page.getByLabel("Pool for Harbourside U10").selectOption({ label: "Pool A" });
  await expect(page.getByRole("heading", { name: "Pool A (1 of 4)" })).toBeVisible();
  await page.getByLabel("Pool for Harbourside White U10").selectOption({ label: "Pool A" });
  await expect(page.getByRole("heading", { name: "Pool A (2 of 4)" })).toBeVisible();
  const warning = "Pool A has 2 Harbourside AFC teams: Harbourside U10, Harbourside White U10.";
  await expect(page.getByText(warning).first()).toBeVisible();

  // Saved for real: still there after a reload
  await page.reload();
  await expect(page.getByRole("heading", { name: "Pool A (2 of 4)" })).toBeVisible();
  await expect(page.getByText(warning)).toBeVisible();

  // N9: the busiest page still fits a 360 px phone without sideways scrolling.
  if (testInfo.project.name === "phone-360") {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  }
});
