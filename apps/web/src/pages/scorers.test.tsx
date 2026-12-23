import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_USER, json, renderAt, sentBody, stubApi } from "@/test-utils";

// Goal scorers at the desk (J13; decision 0019).

const T = "0193f4a2-7c1e-7000-8000-0000000000aa";
const U9 = "0193f4a2-7c1e-7000-8000-0000000000dd";
const F = "0193f4a2-7c1e-7000-8000-000000000001";
const HOME = "0193f4a2-7c1e-7000-8000-000000000101";
const AWAY = "0193f4a2-7c1e-7000-8000-000000000201";
const ARI = "0193f4a2-7c1e-7000-8000-000000000301";
const fixture = {
  id: F,
  ageGroupId: U9,
  ageGroupName: "U9",
  stage: "POOL",
  poolName: "A",
  label: "Pool A, round 1",
  sequence: 1,
  home: { id: HOME, name: "Kauri Park" },
  away: { id: AWAY, name: "Harbourside" },
  winner: "HOME",
  status: "finished",
  startedAt: null,
  matchDay: null,
  placement: null,
  lastChange: null,
  notices: [],
  resultVersion: 1,
  result: {
    outcome: "PLAYED",
    forfeitedBy: null,
    homeGoals: 2,
    awayGoals: 1,
    decidedBy: null,
    homePenalties: null,
    awayPenalties: null,
  },
  flags: [],
};
const goals = (list: unknown[]) => ({
  fixtureId: F,
  label: "Pool A, round 1",
  home: {
    teamId: HOME,
    name: "Kauri Park",
    goals: 2,
    players: [{ id: ARI, fullName: "Ari Example", shirtNumber: 7 }],
  },
  away: { teamId: AWAY, name: "Harbourside", goals: 1, players: [] },
  goals: list,
});
const URL = `/api/tournaments/${T}/fixtures/${F}/goals`;

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("scorers at the desk (J13)", () => {
  it("records one choice per goal from the squad, own goal or unknown", async () => {
    const saved = [
      { side: "HOME", kind: "PLAYER", playerId: ARI },
      { side: "AWAY", kind: "OWN_GOAL", playerId: null },
    ];
    const api = stubApi({
      "GET /api/auth/me": json(200, { ...TEST_USER, role: "DESK" }),
      [`GET /api/tournaments/${T}/desk`]: json(200, {
        tournament: { id: T, name: "Elite Cup", forfeitGoals: 3, poolShootOuts: false },
        access: "desk",
        ageGroups: [{ id: U9, name: "U9" }],
        fixtures: [fixture],
      }),
      [`GET ${URL}`]: json(200, goals([])),
      [`PUT ${URL}`]: json(200, goals(saved)),
    });
    const user = userEvent.setup();
    renderAt(`/tournaments/${T}/desk`);
    await user.click(await screen.findByLabelText("Awaiting result only"));
    await user.click(await screen.findByRole("button", { name: "Scorers" }));
    const form = await screen.findByRole("form", { name: "Scorers, Pool A, round 1" });
    const home = within(form).getByRole("group", { name: /Kauri Park/ });
    const away = within(form).getByRole("group", { name: /Harbourside/ });
    expect(within(home).getAllByRole("combobox")).toHaveLength(2);
    expect(within(away).getAllByRole("combobox")).toHaveLength(1);
    expect(within(away).getByText("No squad entered for Harbourside yet.")).toBeVisible();

    await user.selectOptions(within(home).getByLabelText("Goal 1"), "7 · Ari Example");
    await user.selectOptions(within(away).getByLabelText("Goal 1"), "Own goal by Kauri Park");
    await user.click(within(form).getByRole("button", { name: "Save scorers" }));
    expect(await within(form).findByText("Scorers saved")).toBeVisible();
    // Goal 2 for Kauri Park stays "Not recorded" and is not sent.
    expect(sentBody(api, "PUT", URL)).toEqual({ goals: saved });
  });
});
