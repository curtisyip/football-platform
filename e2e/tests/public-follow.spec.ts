import { expect, test } from "@playwright/test";
import { fullDraw, signIn, unique } from "./support.js";

test("a parent follows a team in their browser, sees it on the home page, and filters the matches to it (J4; decision 0019)", async ({
  page,
  browser,
}, testInfo) => {
  await signIn(page);
  const { tournamentId } = await fullDraw(page, unique("E2E Follow Cup"), { lock: true });

  const parent = await browser.newContext(
    testInfo.project.name === "phone-360" ? { viewport: { width: 360, height: 740 } } : {},
  );
  const phone = await parent.newPage();

  // Nothing followed yet: no "My teams" on the home page, no filter on the matches page.
  await phone.goto(`/t/${tournamentId}`);
  await expect(phone.getByRole("region", { name: "My teams" })).toBeHidden();

  await phone.goto(`/t/${tournamentId}/search?q=B1`);
  await phone.getByRole("link", { name: /^B1\b/ }).first().click();
  await expect(phone.getByRole("heading", { level: 1, name: "B1" })).toBeVisible();
  const follow = phone.getByRole("button", { name: "Follow this team" });
  await follow.click();
  await expect(phone.getByRole("button", { name: "Following" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await phone.goto(`/t/${tournamentId}`);
  const mine = phone.getByRole("region", { name: "My teams" });
  await expect(mine.getByRole("link", { name: "B1" })).toBeVisible();

  await phone.goto(`/t/${tournamentId}/fixtures`);
  const rows = phone.locator(".games tbody tr");
  const all = await rows.count();
  await phone.getByLabel("My teams only").check();
  const visible = phone.locator(".games tbody tr:visible");
  await expect(visible).toHaveCount(3); // B1's three pool matches
  expect(all).toBeGreaterThan(3);
  for (const row of await visible.all()) await expect(row).toContainText("B1");

  // Unfollowing removes the team everywhere.
  await mine.page().goto(`/t/${tournamentId}/search?q=B1`);
  await phone.getByRole("link", { name: /^B1\b/ }).first().click();
  await phone.getByRole("button", { name: "Following" }).click();
  await phone.goto(`/t/${tournamentId}`);
  await expect(phone.getByRole("region", { name: "My teams" })).toBeHidden();
  await parent.close();
});
