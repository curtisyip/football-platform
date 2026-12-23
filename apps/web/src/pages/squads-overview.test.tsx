import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_USER, json, renderAt, stubApi } from "@/test-utils";

// The organiser's squads overview (P2, P3; decision 0018).

const T = "0193f4a2-7c1e-7000-8000-0000000000d1";
const team = (n: number, over: Record<string, unknown> = {}) => ({
  id: `0193f4a2-7c1e-7000-8000-0000000000e${n}`,
  name: `Team ${n}`,
  clubName: `Club ${n}`,
  status: "CONFIRMED",
  players: 12,
  managers: 1,
  passportsChecked: 12,
  passportsToCheck: 0,
  warnings: [],
  ...over,
});
const overview = {
  tournament: { id: T, name: "Elite Cup" },
  ageGroups: [
    {
      id: "0193f4a2-7c1e-7000-8000-0000000000d2",
      name: "U9",
      bornOnOrAfter: "2018-01-01",
      teams: [
        team(1),
        team(2, {
          passportsChecked: 10,
          passportsToCheck: 1,
          warnings: [
            {
              playerId: "0193f4a2-7c1e-7000-8000-0000000000f1",
              code: "no-passport",
              message: "Cam Placeholder has no passport number yet.",
            },
          ],
        }),
      ],
    },
  ],
};

afterEach(() => vi.unstubAllGlobals());

describe("squads overview (P2, P3)", () => {
  it("totals the tournament and filters to teams with something to do", async () => {
    stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/tournaments/${T}/squads`]: json(200, overview),
    });
    renderAt(`/tournaments/${T}/squads`);
    expect(await screen.findByRole("heading", { name: "Squads and passports" })).toBeVisible();
    expect(screen.getByText("Passports to check").nextSibling).toHaveTextContent("1");
    expect(screen.getByText("Players").nextSibling).toHaveTextContent("24");
    expect(screen.getByText("Cam Placeholder has no passport number yet.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Squad of Team 1" })).toBeVisible();

    await userEvent.click(screen.getByLabelText("Only teams with something to do"));
    expect(screen.queryByRole("link", { name: "Squad of Team 1" })).toBeNull();
    expect(screen.getByRole("link", { name: "Squad of Team 2" })).toHaveAttribute(
      "href",
      `/teams/${team(2).id}`,
    );
  });

  it("says when the tournament is not the organiser's", async () => {
    stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/tournaments/${T}/squads`]: json(404, { message: "Tournament not found." }),
    });
    renderAt(`/tournaments/${T}/squads`);
    expect(await screen.findByRole("heading", { name: "Tournament not found" })).toBeVisible();
  });
});
