import { expect, test } from "@playwright/test";
import { credentials, fullDraw, signIn, unique } from "./support.js";

test("enter a score, survive a failed save with retry, and correct it with a preview (G2, G4, G5)", async ({
  page,
}, testInfo) => {
  test.slow(); // the automatic retries wait 1 + 2 + 4 seconds
  await signIn(page);
  const { tournamentId } = await fullDraw(page, unique("E2E Desk Cup"), { lock: true });
  await page.goto(`/tournaments/${tournamentId}/desk`);
  await expect(page.getByText("Showing 48 of 48 matches")).toBeVisible();

  // First entry: find the match, type two scores, save (G2).
  const first = page.getByRole("listitem", { name: "U10 Pool A, round 1: A1 v A2" });
  await first.getByRole("button", { name: "Enter score" }).click();
  await page.keyboard.type("2");
  await first.getByLabel("A2").fill("1");
  await first.getByRole("button", { name: "Save score" }).click();
  await expect(first.getByText("Saved")).toBeVisible();
  await expect(first.getByText("A1 2-1 A2")).toBeVisible();

  // A failed save stays on screen and is retried; nothing is lost (G5).
  let blocked = true;
  await page.route("**/fixtures/*/result", (route) =>
    blocked ? route.abort("internetdisconnected") : route.fallback(),
  );
  const second = page.getByRole("listitem", { name: "U10 Pool A, round 1: A3 v A4" });
  await second.getByRole("button", { name: "Enter score" }).click();
  await page.keyboard.type("0");
  await second.getByLabel("A4").fill("3");
  await second.getByRole("button", { name: "Save score" }).click();
  const unsaved = page.getByRole("region", { name: "Not saved (1)" });
  await expect(unsaved.getByText("U10 Pool A, round 1: A3 0-3 A4")).toBeVisible();
  await expect(page.getByText("No connection")).toBeVisible();
  await expect(unsaved.getByRole("button", { name: "Retry" })).toBeVisible({ timeout: 15_000 });

  // Still there after a reload, and saved once the connection is back.
  await page.reload();
  await expect(
    page.getByRole("region", { name: "Not saved (1)" }).getByText("U10 Pool A, round 1: A3 0-3 A4"),
  ).toBeVisible();
  blocked = false;
  await page
    .getByRole("region", { name: "Not saved (1)" })
    .getByRole("button", { name: "Retry" })
    .click();
  await expect(
    page.getByRole("listitem", { name: "U10 Pool A, round 1: A3 v A4" }).getByText("Saved"),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: /Not saved/ })).toHaveCount(0);

  // N9: the desk fits a 360 px phone.
  if (testInfo.project.name === "phone-360") {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  }

  // Correct the first score: preview the standings change, then confirm (G4).
  await page.getByLabel("Awaiting result only").uncheck();
  const corrected = page.getByRole("listitem", { name: "U10 Pool A, round 1: A1 v A2" });
  await corrected.getByRole("button", { name: "Correct" }).click();
  await corrected.getByLabel("A1").fill("0");
  await corrected.getByRole("button", { name: "Preview change" }).click();
  const preview = corrected.getByLabel("Correction preview");
  await expect(preview.getByText("Pool A standings change:")).toBeVisible();
  await preview.getByRole("button", { name: "Confirm correction" }).click();
  await expect(corrected.getByText("A1 0-1 A2")).toBeVisible();

  // The standings on the age group page follow the results.
  await page.goto(`/tournaments/${tournamentId}`);
  await page.getByRole("link", { name: "U10" }).click();
  const poolA = page.getByRole("table", { name: "Pool A standings" });
  // A4 (won 3-0) and A2 (won 1-0 after the correction) have 3 points; goal difference puts A4 first.
  await expect(poolA.getByRole("row").nth(1)).toContainText("A4");
  await expect(poolA.getByRole("row").nth(2)).toContainText("A2");
  await expect(page.getByRole("heading", { name: "Pool A · 2 of 6 results" })).toBeVisible();
});

test("a desk volunteer given access scores matches but sees no setup (A2)", async ({
  page,
  browser,
}) => {
  await signIn(page);
  const name = unique("E2E Volunteer Cup");
  const { tournamentId } = await fullDraw(page, name, { lock: true });
  await page.goto(`/tournaments/${tournamentId}`);
  const desk = credentials("desk");
  await page.getByLabel("Desk account email").fill(desk.email);
  await page.getByRole("button", { name: "Give desk access" }).click();
  await expect(
    page.getByRole("region", { name: "Desk volunteers" }).getByText(desk.email),
  ).toBeVisible();

  const context = await browser.newContext();
  const volunteer = await context.newPage();
  await signIn(volunteer, "desk");
  await expect(volunteer.getByRole("link", { name: "New tournament" })).toHaveCount(0);
  await volunteer.getByRole("link", { name: new RegExp(name) }).click();
  await expect(volunteer.getByRole("heading", { name: "Score desk" })).toBeVisible();
  const match = volunteer.getByRole("listitem", { name: "U10 Pool B, round 1: B1 v B2" });
  await match.getByRole("button", { name: "Enter score" }).click();
  await volunteer.keyboard.type("1");
  await match.getByLabel("B2").fill("1");
  await match.getByRole("button", { name: "Save score" }).click();
  await expect(match.getByText("Saved")).toBeVisible();

  await volunteer.goto(`/tournaments/${tournamentId}`);
  await expect(volunteer.getByRole("heading", { name: "Tournament not found" })).toBeVisible();
  await context.close();
});
