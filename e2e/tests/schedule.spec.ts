import { expect, test } from "@playwright/test";
import { fullDraw, signIn, unique } from "./support.js";

test("place matches with the slot picker; a double-booked pitch warns but can be overridden (F1-F4)", async ({
  page,
}) => {
  await signIn(page);
  const { tournamentId } = await fullDraw(page, unique("E2E Schedule Cup"), { lock: true });
  // One venue with two pitches, through the API like the draw.
  await page.evaluate(async (id) => {
    const headers = { "Content-Type": "application/json", "X-Requested-With": "football-app" };
    const post = async (path: string, body: unknown) => {
      const res = await fetch(path, { method: "POST", headers, body: JSON.stringify(body) });
      if (!res.ok) throw new Error(`${path}: ${res.status}`);
      return res.json();
    };
    const t = await post(`/api/tournaments/${id}/venues`, { name: "Park" });
    const venueId: string = t.venues[0].id;
    await post(`/api/tournaments/${id}/venues/${venueId}/pitches`, { name: "1" });
    await post(`/api/tournaments/${id}/venues/${venueId}/pitches`, { name: "2" });
  }, tournamentId);

  await page.goto(`/tournaments/${tournamentId}`);
  await page.getByRole("link", { name: "Schedule" }).click();
  await expect(page.getByText("U10: 48 of 48 to place")).toBeVisible();

  const toPlace = page.getByRole("region", { name: /To place/ });
  const matchRows = toPlace
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: /Place|Close/ }) });
  const firstRow = matchRows.first();
  const firstName = (await firstRow.getAttribute("aria-label")) ?? "";
  await firstRow.getByRole("button", { name: "Place" }).click();
  await expect(firstRow.getByLabel("Kick-off")).toHaveValue("09:00");
  await firstRow.getByRole("button", { name: "Place", exact: true }).last().click();

  const placed = page.getByRole("region", { name: /Placed/ });
  await expect(placed.getByRole("listitem", { name: firstName })).toContainText("09:00 · Pitch 1");
  await expect(page.getByText("U10: 47 of 48 to place")).toBeVisible();

  // The next match defaults to when Pitch 1 is free; 09:15 double-books it.
  const second = matchRows.first();
  await second.getByRole("button", { name: "Place" }).click();
  await expect(second.getByLabel("Kick-off")).toHaveValue("09:30");
  await second.getByLabel("Kick-off").fill("09:15");
  await expect(second.getByRole("status")).toContainText("Pitch 1 is double-booked at");
  await second.getByRole("button", { name: "Place anyway" }).click();

  await expect(page.getByRole("region", { name: /1 warning/ })).toContainText(
    "Pitch 1 is double-booked",
  );
  await expect(page.getByText("U10: 46 of 48 to place")).toBeVisible();
});
