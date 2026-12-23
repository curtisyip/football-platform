import { expect, test } from "@playwright/test";
import { fullDraw, signIn, unique } from "./support.js";

test("an open public page picks up a new score by itself within a refresh check (J9; decision 0019)", async ({
  page,
  browser,
}) => {
  await signIn(page);
  const { tournamentId } = await fullDraw(page, unique("E2E Live Cup"), { lock: true });

  const parent = await browser.newContext();
  const phone = await parent.newPage();
  await phone.clock.install();
  await phone.goto(`/t/${tournamentId}/fixtures`);
  const row = phone.locator(".games tbody tr").filter({ hasText: "Pool B, round 1" }).first();
  await expect(row).toContainText("B1");
  await expect(row.locator("td.sc")).toHaveText("v");
  const url = phone.url();

  await page.goto(`/tournaments/${tournamentId}/desk`);
  const match = page.getByRole("listitem", { name: "U10 Pool B, round 1: B1 v B2" });
  await match.getByRole("button", { name: "Enter score" }).click();
  await match.getByLabel("B1", { exact: true }).fill("4");
  await match.getByLabel("B2", { exact: true }).fill("1");
  await match.getByRole("button", { name: "Save score" }).click();
  await expect(match.getByText("Saved")).toBeVisible();

  // No reload: the 30-second check notices the change and swaps the page content.
  await phone.clock.runFor(31_000);
  await expect(row.locator("td.sc")).toHaveText("4 – 1");
  expect(phone.url()).toBe(url);
  await parent.close();
});
