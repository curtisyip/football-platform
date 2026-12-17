import { expect, test, type Page } from "@playwright/test";
import { signIn, unique } from "./support.js";

/**
 * Sets up a full draw through the real API from inside the signed-in page (same origin,
 * real CSRF checks): a tournament, a U10 age group and 16 teams in 4 pools of 4. Team
 * "P1" is Pool P, position 1. Returns the age group page's path.
 */
async function fullDraw(page: Page, name: string): Promise<string> {
  return page.evaluate(async (tournamentName) => {
    const call = async (method: string, path: string, body?: unknown) => {
      const headers = { "Content-Type": "application/json", "X-Requested-With": "football-app" };
      const res = await fetch(
        path,
        body === undefined ? { method, headers } : { method, headers, body: JSON.stringify(body) },
      );
      if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
      return res.json();
    };
    const t = await call("POST", "/api/tournaments", {
      name: tournamentName,
      startDate: "2027-01-16",
      endDate: "2027-01-17",
    });
    const withAgeGroup = await call("POST", `/api/tournaments/${t.id}/age-groups`, { name: "U10" });
    const ageGroupId: string = withAgeGroup.ageGroups[0].id;
    const base = `/api/tournaments/${t.id}/age-groups/${ageGroupId}`;
    const detail = await call("GET", base);
    for (const pool of detail.pools as { id: string; name: string }[]) {
      for (const position of [1, 2, 3, 4]) {
        const added = await call("POST", `${base}/teams`, {
          name: `${pool.name}${position}`,
          clubName: `Club ${pool.name}${position}`,
        });
        const team = added.ageGroup.teams.find(
          (x: { name: string }) => x.name === `${pool.name}${position}`,
        );
        await call("PUT", `${base}/teams/${team.id}/placement`, { poolId: pool.id });
      }
    }
    return `/tournaments/${t.id}/age-groups/${ageGroupId}`;
  }, name);
}

test("lock the draw, swap two teams with a preview, and unlock (D4, E1)", async ({
  page,
}, testInfo) => {
  const fitsPhone = async () => {
    // N9: no sideways scrolling on a 360 px phone.
    if (testInfo.project.name !== "phone-360") return;
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  };
  await signIn(page);
  await page.goto(await fullDraw(page, unique("E2E Lock Cup")));
  await expect(page.getByRole("heading", { name: "Pool D (4 of 4)" })).toBeVisible();

  // Review: the 24 fixtures to be created, then lock
  await page.getByRole("button", { name: "Review and lock" }).click();
  await expect(page.getByText(/creates 24 fixtures/)).toBeVisible();
  await page.getByRole("button", { name: "Lock draw" }).click();
  await expect(page.getByText(/Locked .* 24 fixtures\./)).toBeVisible();
  const fixtures = page.getByRole("region", { name: /^Fixtures/ });
  await expect(fixtures.getByRole("heading", { name: "Fixtures (24)" })).toBeVisible();
  await expect(fixtures.getByRole("listitem")).toHaveCount(24);
  await expect(fixtures.getByRole("listitem").first()).toHaveText("Pool AA1 v A2");
  await expect(page.getByLabel("Pool for A1")).toHaveCount(0);

  // Swap A1 and B1: preview first, nothing changes until confirmed
  await page.getByRole("button", { name: "Swap two teams" }).click();
  await page.getByLabel("Team", { exact: true }).selectOption({ label: "Pool A: A1" });
  await page.getByLabel("Swap with").selectOption({ label: "Pool B: B1" });
  await page.getByRole("button", { name: "Preview swap" }).click();
  await expect(
    page.getByText("A1 moves from Pool A to Pool B, and B1 from Pool B to Pool A."),
  ).toBeVisible();
  await expect(fixtures.getByRole("listitem").first()).toHaveText("Pool AA1 v A2");
  await fitsPhone();
  await page.getByRole("button", { name: "Confirm swap" }).click();
  await expect(fixtures.getByRole("listitem").first()).toHaveText("Pool AB1 v A2");
  await expect(fixtures.getByRole("listitem")).toHaveCount(24);

  // Saved for real
  await page.reload();
  await expect(fixtures.getByRole("listitem").first()).toHaveText("Pool AB1 v A2");
  await fitsPhone();

  // Unlock after confirming: fixtures go, pools are editable again
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Unlock draw" }).click();
  await expect(page.getByRole("button", { name: "Review and lock" })).toBeVisible();
  await expect(fixtures).toHaveCount(0);
  await expect(page.getByLabel("Pool for B1")).toHaveValue(/.+/);
});
