import { expect, test } from "@playwright/test";
import { credentials, signIn } from "./support.js";

test("a signed-out visitor is sent to sign in, and a wrong password is explained (A1)", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.getByLabel("Email").fill(credentials().email);
  await page.getByLabel("Password").fill("not the right password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Email or password is incorrect.")).toBeVisible();
});

test("signs in, keeps the session across a reload, and signs out", async ({ page }) => {
  await signIn(page);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Tournaments" })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("touch targets are at least 44 px tall on a phone (N9)", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "phone-360", "phone layout only");
  await page.goto("/sign-in");
  for (const control of [page.getByRole("button", { name: "Sign in" }), page.getByLabel("Email")]) {
    const box = await control.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});
