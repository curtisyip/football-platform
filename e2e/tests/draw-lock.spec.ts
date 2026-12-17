import { expect, test } from "@playwright/test";
import { fullDraw, signIn, unique } from "./support.js";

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
  await page.goto((await fullDraw(page, unique("E2E Lock Cup"))).path);
  await expect(page.getByRole("heading", { name: "Pool D (4 of 4)" })).toBeVisible();

  // Review: the 24 pool and 24 bracket fixtures to be created, then lock
  await page.getByRole("button", { name: "Review and lock" }).click();
  await expect(page.getByText(/creates 48 fixtures/)).toBeVisible();
  await page.getByRole("button", { name: "Lock draw" }).click();
  await expect(
    page.getByText(/Locked .* 24 pool fixtures, then the Cup and Plate\./),
  ).toBeVisible();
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
