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

test("a pitch closure: shift its matches with a preview and one notice, seen on the public site (I6-I8)", async ({
  page,
}) => {
  await signIn(page);
  const { tournamentId } = await fullDraw(page, unique("E2E Bulk Cup"), { lock: true });
  // Two pitches and three matches on pitch 1, through the API.
  await page.evaluate(async (id) => {
    const headers = { "Content-Type": "application/json", "X-Requested-With": "football-app" };
    const send = async (method: string, path: string, body: unknown) => {
      const res = await fetch(path, { method, headers, body: JSON.stringify(body) });
      if (!res.ok) throw new Error(`${path}: ${res.status}`);
      return res.json();
    };
    const t = await send("POST", `/api/tournaments/${id}/venues`, { name: "Park" });
    const venueId: string = t.venues[0].id;
    await send("POST", `/api/tournaments/${id}/venues/${venueId}/pitches`, { name: "1" });
    await send("POST", `/api/tournaments/${id}/venues/${venueId}/pitches`, { name: "2" });
    const view = await (await fetch(`/api/tournaments/${id}/schedule`)).json();
    const pitch1: string = view.pitches[0].id;
    const date: string = view.tournament.startDate;
    for (const [i, time] of ["09:00", "09:30", "10:00"].entries()) {
      await send("PUT", `/api/tournaments/${id}/fixtures/${view.fixtures[i].id}/placement`, {
        placement: { pitchId: pitch1, date, time },
      });
    }
  }, tournamentId);

  await page.goto(`/tournaments/${tournamentId}/schedule`);
  const bulk = page.getByRole("region", { name: "Shift or move matches" });
  await bulk.getByRole("button", { name: "Open" }).click();
  await bulk.getByLabel("Kicking off from").fill("09:30");
  await bulk.getByLabel("Minutes (negative for earlier)").fill("45");
  await bulk.getByRole("button", { name: "Preview" }).click();

  const preview = bulk.getByRole("region", { name: "Preview" });
  await expect(preview).toContainText("2 matches change:");
  await expect(preview).toContainText("09:30 Pitch 1 → 10:15 Pitch 1");
  const tick = preview.getByLabel("Publish a notice on the public site");
  if (!(await tick.isChecked())) await tick.check();
  await preview
    .getByLabel("Notice", { exact: true })
    .fill("Pitch 1 matches from 09:30 are 45 minutes later.");
  await preview.getByRole("button", { name: "Apply" }).click();
  await expect(bulk.getByRole("status")).toContainText("2 matches changed.");
  await expect(page.getByRole("region", { name: /Notices/ })).toContainText(
    "Pitch 1 matches from 09:30 are 45 minutes later.",
  );

  await page.goto(`/t/${tournamentId}/fixtures`);
  await expect(page.getByRole("region", { name: "Notices" })).toContainText(
    "Pitch 1 matches from 09:30 are 45 minutes later.",
  );
  await expect(page.locator("s").first()).toContainText("09:30 · Pitch 1");
  await expect(page.getByText(/Time changed/).first()).toBeVisible();
});
