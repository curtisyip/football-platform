import { expect, test } from "@playwright/test";
import { fullDraw, signIn, unique } from "./support.js";

test("the organiser adds a referee and appoints them, and the referee sees the match (R1, R2, R3)", async ({
  page,
}) => {
  await signIn(page);
  const { tournamentId } = await fullDraw(page, unique("E2E Ref Cup"), { lock: true });
  await page.goto(`/tournaments/${tournamentId}`);
  await page.getByRole("link", { name: "Referees" }).click();
  await expect(page.getByRole("heading", { name: "Referees", level: 1 })).toBeVisible();

  const email = `e2e-referee-${Math.random().toString(36).slice(2, 10)}@example.test`;
  await page.getByLabel("Referee's name").fill("E2E Referee");
  await page.getByLabel("Referee's email").fill(email);
  await page.getByRole("button", { name: "Add referee" }).click();
  const password = (await page.locator("code").textContent()) ?? "";
  expect(password).toMatch(/^[a-z2-9]{5}(-[a-z2-9]{5}){3}$/);

  // R2: appoint to the first match.
  await page
    .getByLabel("Referee for U10 Pool A, round 1, A1 v A2")
    .selectOption({ label: "E2E Referee" });
  await expect(page.getByText(/1 match$/)).toBeVisible();

  // R3: the referee signs in and sees it.
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "My matches" })).toBeVisible();
  await expect(page.getByText("A1 v A2")).toBeVisible();
  await expect(page.getByText(/U10 Pool A, round 1/)).toBeVisible();
});
