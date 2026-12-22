import { expect, test } from "@playwright/test";
import { fullDraw, signIn, unique } from "./support.js";

test("pools fill the Cup, a knockout goes to penalties, and a correction clears it with a preview (E3, E4, G3)", async ({
  page,
}) => {
  await signIn(page);
  const { path, tournamentId } = await fullDraw(page, unique("E2E Bracket Cup"), {
    lock: true,
    poolResults: true,
  });

  // Every pool is complete, so the quarter-finals have their teams; later rounds wait.
  await page.goto(path);
  const cup = page.getByRole("region", { name: "Cup", exact: true });
  await expect(cup.getByRole("listitem", { name: "Cup QF1: A1 v B2" })).toBeVisible();
  await expect(
    cup.getByRole("listitem", { name: "Cup SF1: Winner Cup QF1 v Winner Cup QF2" }),
  ).toBeVisible();
  const plate = page.getByRole("region", { name: "Plate", exact: true });
  await expect(plate.getByRole("listitem", { name: "Plate QF1: A3 v B4" })).toBeVisible();

  // At the desk: a semi-final cannot be entered yet; a level quarter-final needs penalties.
  await page.goto(`/tournaments/${tournamentId}/desk`);
  await page.getByText(/matches waiting for earlier results/).click();
  const sf1 = page.getByRole("listitem", { name: "U10 Cup SF1: Winner Cup QF1 v Winner Cup QF2" });
  await expect(sf1.getByText(/teams are not known yet/)).toBeVisible();
  await expect(sf1.getByRole("button", { name: "Enter score" })).toHaveCount(0);

  const qf1 = page.getByRole("listitem", { name: "U10 Cup QF1: A1 v B2" });
  await qf1.getByRole("button", { name: "Enter score" }).click();
  await qf1.getByLabel("A1", { exact: true }).fill("1");
  await qf1.getByLabel("B2", { exact: true }).fill("1");
  await qf1.getByLabel("A1 penalties").fill("4");
  await qf1.getByLabel("B2 penalties").fill("3");
  await qf1.getByRole("button", { name: "Save score" }).click();
  await expect(qf1.getByText("A1 go through.")).toBeVisible();
  await expect(qf1.getByText("A1 1-1 B2 (A1 won 4-3 on penalties)")).toBeVisible();
  await expect(
    page.getByRole("listitem", { name: "U10 Cup SF1: A1 v Winner Cup QF2" }),
  ).toBeVisible();

  // Correct a Pool A result so A2 tops the pool: the preview shows the quarter-final it clears.
  await page.getByLabel("Awaiting result only").uncheck();
  const poolMatch = page.getByRole("listitem", { name: "U10 Pool A, round 1: A1 v A2" });
  await poolMatch.getByRole("button", { name: "Correct" }).click();
  await poolMatch.getByLabel("A1", { exact: true }).fill("0");
  await poolMatch.getByLabel("A2", { exact: true }).fill("1");
  await poolMatch.getByRole("button", { name: "Preview change" }).click();
  const preview = poolMatch.getByLabel("Correction preview");
  await expect(preview.getByText("Cup QF1 (home): A1 → A2")).toBeVisible();
  await expect(preview.getByRole("alert")).toContainText("Cup QF1: A1 1-1 B2");
  await preview.getByRole("button", { name: "Confirm and clear them" }).click();
  await expect(poolMatch.getByText("A1 0-1 A2")).toBeVisible();
  const newQf1 = page.getByRole("listitem", { name: "U10 Cup QF1: A2 v B2" });
  await expect(newQf1.getByText("Awaiting result")).toBeVisible();

  // The bracket on the age group page follows.
  await page.goto(path);
  await expect(cup.getByRole("listitem", { name: "Cup QF1: A2 v B2" })).toBeVisible();
  await expect(cup.getByRole("listitem", { name: "Cup QF3: B1 v A1" })).toBeVisible();
});
