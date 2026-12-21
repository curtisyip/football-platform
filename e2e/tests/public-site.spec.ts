import { expect, test } from "@playwright/test";
import { fullDraw, signIn, unique } from "./support.js";

test("a parent finds a team's page from the tournament home, with JavaScript off, and sees new scores on refresh (J1, J3, J9, N2, N9)", async ({
  page,
  browser,
}, testInfo) => {
  await signIn(page);
  const name = unique("E2E Public Cup");
  const { tournamentId } = await fullDraw(page, name, { lock: true });

  // A parent's phone: no login, and no JavaScript at all (N2).
  const parent = await browser.newContext({
    javaScriptEnabled: false,
    ...(testInfo.project.name === "phone-360" ? { viewport: { width: 360, height: 740 } } : {}),
  });
  const phone = await parent.newPage();
  await phone.goto(`/t/${tournamentId}`);
  await expect(phone.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(phone.getByText(/Last updated/)).toBeVisible();
  await phone.getByText("Find a team").first().click(); // <details> opens without JavaScript
  await phone.getByRole("link", { name: "B1", exact: true }).click();

  await expect(phone.getByRole("heading", { level: 1, name: "B1" })).toBeVisible();
  const next = phone.getByRole("region", { name: "Next match" });
  await expect(next).toContainText("Pool B, round 1");
  await expect(next).toContainText("v B2");
  await expect(phone.getByText("Where they could go")).toBeVisible();
  await expect(phone.getByText("Finish 1st in Pool B:")).toContainText("Cup QF3");
  if (testInfo.project.name === "phone-360") {
    const box = await phone.locator("main").boundingBox();
    expect(box?.width ?? 0).toBeLessThanOrEqual(360);
  }

  // The desk enters a score; the parent refreshes and sees it.
  await page.goto(`/tournaments/${tournamentId}/desk`);
  const match = page.getByRole("listitem", { name: "U10 Pool B, round 1: B1 v B2" });
  await match.getByRole("button", { name: "Enter score" }).click();
  await match.getByLabel("B1", { exact: true }).fill("2");
  await match.getByLabel("B2", { exact: true }).fill("0");
  await match.getByRole("button", { name: "Save score" }).click();
  await expect(match.getByText("Saved")).toBeVisible();

  await phone.getByRole("link", { name: "Refresh" }).click();
  const played = phone.getByRole("listitem").filter({ hasText: "Pool B, round 1" }).first();
  await expect(played).toContainText("B1");
  await expect(played).toContainText("2");
  await expect(phone.getByRole("region", { name: "Next match" })).toContainText("Pool B, round 2");
  await parent.close();
});
