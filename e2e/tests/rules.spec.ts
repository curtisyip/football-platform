import { expect, test } from "@playwright/test";
import { signIn, unique } from "./support.js";

test("change the standings rules and keep them after a reload (B3, H1)", async ({
  page,
}, testInfo) => {
  await signIn(page);
  await page.getByRole("link", { name: "New tournament" }).click();
  await page.getByLabel("Tournament name").fill(unique("E2E Rules Cup"));
  await page.getByLabel("First day").fill("2027-01-16");
  await page.getByLabel("Last day").fill("2027-01-17");
  await page.getByRole("button", { name: "Create tournament" }).click();

  const rules = page.getByRole("region", { name: "Standings rules" });
  await expect(rules.getByText("Win 3, draw 1, loss 0 points.")).toBeVisible();
  await rules.getByRole("button", { name: "Edit rules" }).click();

  // N9: the edit form fits a 360 px phone.
  if (testInfo.project.name === "phone-360") {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  }

  await page.getByLabel("For a draw").fill("2");
  await page.getByLabel("For a loss").fill("1");
  // Default order: goal difference, goals scored, head-to-head points, ... (decision 0011).
  await page.getByRole("button", { name: "Move Head-to-head points up" }).click();
  await page.getByRole("button", { name: "Save rules" }).click();
  await expect(rules.getByText("Win 3, draw 2, loss 1 points.")).toBeVisible();

  await page.reload();
  await expect(rules.getByText("Win 3, draw 2, loss 1 points.")).toBeVisible();
  await expect(rules.getByRole("listitem").nth(1)).toHaveText("Head-to-head points");
});
