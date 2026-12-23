import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_USER, json, renderAt, stubApi } from "@/test-utils";

// Printable match sheets (R4, K1; decision 0018 §6).

const T = "0193f4a2-7c1e-7000-8000-0000000000a1";
const RAE = {
  id: "0193f4a2-7c1e-7000-8000-0000000000a2",
  name: "Rae Referee",
  email: "rae@example.nz",
  canResetPassword: true,
  appointments: 1,
};
const sheet = (over: Record<string, unknown> = {}) => ({
  fixtureId: "0193f4a2-7c1e-7000-8000-0000000000a3",
  ageGroupId: "0193f4a2-7c1e-7000-8000-0000000000a4",
  ageGroupName: "U10",
  label: "Pool A, round 1",
  status: "awaiting",
  matchDay: "2027-01-16",
  placement: {
    pitchId: "0193f4a2-7c1e-7000-8000-0000000000a5",
    pitchName: "Pitch 1",
    venueName: "Ref Park",
    startsAt: "2027-01-15T20:00:00.000Z",
    date: "2027-01-16",
    time: "09:00",
  },
  tournament: { id: T, name: "Elite Cup" },
  knockout: false,
  refereeName: "Rae Referee",
  home: {
    id: "0193f4a2-7c1e-7000-8000-0000000000a6",
    name: "Kauri FC",
    squad: [{ shirtNumber: 7, fullName: "Ari Example" }],
  },
  away: { id: null, name: "A2", squad: [] },
  ...over,
});
const board = {
  tournament: { id: T, name: "Elite Cup" },
  referees: [RAE],
  matches: [],
  warnings: [],
};

afterEach(() => vi.unstubAllGlobals());

describe("match sheets (R4, K1)", () => {
  it("prints one sheet per match with the squads, filtered by referee", async () => {
    const fetchMock = stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/tournaments/${T}`]: json(500, { message: "Not needed here" }),
      [`GET /api/tournaments/${T}/referees`]: json(200, board),
      [`GET /api/tournaments/${T}/match-sheets`]: json(200, [
        sheet(),
        sheet({
          fixtureId: "0193f4a2-7c1e-7000-8000-0000000000a7",
          label: "Cup final",
          knockout: true,
          refereeName: null,
        }),
      ]),
      [`GET /api/tournaments/${T}/match-sheets?refereeId=${RAE.id}`]: json(200, [sheet()]),
    });
    renderAt(`/tournaments/${T}/match-sheets`);
    const first = await screen.findByRole("article", {
      name: "Match sheet: U10 Pool A, round 1, Kauri FC v A2",
    });
    expect(within(first).getByText("Ari Example")).toBeVisible();
    expect(within(first).getByText("Rae Referee")).toBeVisible();
    expect(within(first).queryByLabelText("Penalty score")).toBeNull();
    const final = screen.getByRole("article", { name: /Cup final/ });
    expect(within(final).getByLabelText("Penalty score")).toBeVisible();

    await userEvent.selectOptions(await screen.findByLabelText("Referee"), RAE.id);
    expect(await screen.findAllByRole("article")).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/tournaments/${T}/match-sheets?refereeId=${RAE.id}`,
      expect.anything(),
    );
  });

  it("gives a referee their own sheets", async () => {
    stubApi({
      "GET /api/auth/me": json(200, { ...TEST_USER, role: "REFEREE" }),
      "GET /api/my/match-sheets": json(200, [sheet()]),
    });
    renderAt("/my/match-sheets");
    expect(await screen.findByRole("heading", { name: "My match sheets" })).toBeVisible();
    expect(await screen.findAllByRole("article")).toHaveLength(1);
  });
});
