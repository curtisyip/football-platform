import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_USER, json, renderAt, sentBody, stubApi } from "@/test-utils";

const ID = "0193f4a2-7c1e-7000-8000-0000000000aa";
const DEFAULTS = {
  points: { win: 3, draw: 1, loss: 0 },
  tiebreakers: [
    "h2h-points",
    "h2h-goal-difference",
    "h2h-goals-for",
    "goal-difference",
    "goals-for",
  ],
  reapplyHeadToHead: true,
  shootOuts: { enabled: false, win: 3, loss: 0, winnerGoal: true },
  forfeitGoals: 3,
  schedule: { matchMinutes: 30, minRestMinutes: 30 },
  seeding: {
    cup: [
      ["A1", "B2"],
      ["C1", "D2"],
      ["B1", "A2"],
      ["D1", "C2"],
    ],
    plate: [
      ["A3", "B4"],
      ["C3", "D4"],
      ["B3", "A4"],
      ["D3", "C4"],
    ],
  },
};
const detail = (rules: object = DEFAULTS) => ({
  id: ID,
  name: "Elite Cup",
  startDate: "2027-01-16",
  endDate: "2027-01-17",
  timeZone: "Pacific/Auckland",
  access: "organiser",
  deskVolunteers: [],
  publicInfo: {
    heroImageUrl: null,
    heroVideoUrl: null,
    about: null,
    keyDates: null,
    contactName: null,
    contactEmail: null,
  },
  venues: [],
  ageGroups: [],
  rules,
});

afterEach(() => vi.unstubAllGlobals());

const rulesRegion = () => screen.getByRole("region", { name: "Rules" });

describe("standings rules (B3, H1)", () => {
  it("shows the points, the tiebreakers in order and the manual last resort", async () => {
    stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/tournaments/${ID}`]: json(200, detail()),
    });
    renderAt(`/tournaments/${ID}`);
    await screen.findByRole("heading", { name: "Rules" });
    expect(within(rulesRegion()).getByText("Win 3, draw 1, loss 0 points.")).toBeInTheDocument();
    expect(
      within(rulesRegion()).getByText("A forfeit counts as 3-0 to the other team."),
    ).toBeInTheDocument();
    expect(
      within(rulesRegion())
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual([
      "Head-to-head points",
      "Head-to-head goal difference",
      "Head-to-head goals scored",
      "Goal difference",
      "Goals scored",
      "The organiser's decision",
    ]);
  });

  it("edits points, reorders, removes and adds tiebreakers, and saves", async () => {
    const saved = {
      points: { win: 3, draw: 2, loss: 1 },
      tiebreakers: ["goal-difference", "h2h-points", "h2h-goal-difference", "goals-for", "wins"],
      reapplyHeadToHead: false,
      shootOuts: DEFAULTS.shootOuts,
      forfeitGoals: 3,
      schedule: { matchMinutes: 30, minRestMinutes: 30 },
      seeding: DEFAULTS.seeding,
    };
    const fetchMock = stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/tournaments/${ID}`]: json(200, detail()),
      [`PUT /api/tournaments/${ID}/rules`]: json(200, detail(saved)),
    });
    renderAt(`/tournaments/${ID}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Edit rules" }));

    await user.clear(screen.getByLabelText("For a draw"));
    await user.type(screen.getByLabelText("For a draw"), "2");
    await user.clear(screen.getByLabelText("For a loss"));
    await user.type(screen.getByLabelText("For a loss"), "1");
    for (let i = 0; i < 3; i++)
      await user.click(screen.getByRole("button", { name: "Move Goal difference up" }));
    await user.click(screen.getByRole("button", { name: "Remove Head-to-head goals scored" }));
    await user.selectOptions(screen.getByLabelText("Add a tiebreaker"), "Wins");
    await user.click(screen.getByLabelText(/Apply head-to-head again/));
    await user.click(screen.getByRole("button", { name: "Save rules" }));

    expect(
      await within(rulesRegion()).findByText("Win 3, draw 2, loss 1 points."),
    ).toBeInTheDocument();
    expect(sentBody(fetchMock, "PUT", `/api/tournaments/${ID}/rules`)).toEqual(saved);
  });

  it("turns on shoot-outs for level pool matches (decision 0011 §4)", async () => {
    const saved = { ...DEFAULTS, shootOuts: { enabled: true, win: 3, loss: 1, winnerGoal: false } };
    const fetchMock = stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/tournaments/${ID}`]: json(200, detail()),
      [`PUT /api/tournaments/${ID}/rules`]: json(200, detail(saved)),
    });
    renderAt(`/tournaments/${ID}`);
    expect(await screen.findByText("Pool matches can end level (a draw).")).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Edit rules" }));
    expect(screen.queryByLabelText("For a shoot-out win")).not.toBeInTheDocument();
    await user.click(screen.getByLabelText(/goes to a penalty shoot-out/));
    expect(screen.getByLabelText("For a shoot-out win")).toHaveValue("3");
    await user.clear(screen.getByLabelText("For a shoot-out loss"));
    await user.type(screen.getByLabelText("For a shoot-out loss"), "1");
    await user.click(screen.getByLabelText(/one extra goal/));
    await user.click(screen.getByRole("button", { name: "Save rules" }));
    expect(
      await within(rulesRegion()).findByText(
        "A level pool match goes to a shoot-out: 3 points to the winner, 1 to the loser.",
      ),
    ).toBeInTheDocument();
    expect(sentBody(fetchMock, "PUT", `/api/tournaments/${ID}/rules`)).toEqual(saved);
  });

  it("explains impossible points without sending anything", async () => {
    const fetchMock = stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/tournaments/${ID}`]: json(200, detail()),
    });
    renderAt(`/tournaments/${ID}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Edit rules" }));
    await user.clear(screen.getByLabelText("For a win"));
    await user.type(screen.getByLabelText("For a win"), "1");
    await user.click(screen.getByRole("button", { name: "Save rules" }));
    expect(await screen.findByText("A win must be worth more than a draw.")).toBeInTheDocument();
    expect(screen.getByLabelText("For a win")).toHaveAttribute("aria-invalid", "true");
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(false);
  });

  it("needs at least one tiebreaker, and can go back to the defaults", async () => {
    stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/tournaments/${ID}`]: json(200, detail({ ...DEFAULTS, tiebreakers: ["wins"] })),
    });
    renderAt(`/tournaments/${ID}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Edit rules" }));
    await user.click(screen.getByRole("button", { name: "Remove Wins" }));
    await user.click(screen.getByRole("button", { name: "Save rules" }));
    expect(await screen.findByText("Choose at least one tiebreaker.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Use defaults" }));
    const order = screen.getByRole("list", { name: "Tiebreaker order" });
    expect(within(order).getAllByRole("listitem")).toHaveLength(6);
    expect(screen.queryByText("Choose at least one tiebreaker.")).not.toBeInTheDocument();
  });

  it("edits the seeding map and refuses one that repeats a position (E5)", async () => {
    const fetchMock = stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/tournaments/${ID}`]: json(200, detail()),
      [`PUT /api/tournaments/${ID}/rules`]: json(200, detail()),
    });
    renderAt(`/tournaments/${ID}`);
    expect(
      await screen.findByText(/Cup quarter-finals: A1 v B2, C1 v D2, B1 v A2, D1 v C2\./),
    ).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Edit rules" }));
    await user.selectOptions(screen.getByLabelText("Cup QF1 away"), "A2");
    await user.click(screen.getByRole("button", { name: "Save rules" }));
    expect(
      await screen.findByText("A2 appears more than once in the Cup.", {
        exact: false,
      }),
    ).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(false);

    await user.selectOptions(screen.getByLabelText("Cup QF3 away"), "B2");
    await user.click(screen.getByRole("button", { name: "Save rules" }));
    await screen.findByRole("button", { name: "Edit rules" });
    expect(sentBody(fetchMock, "PUT", `/api/tournaments/${ID}/rules`)).toMatchObject({
      seeding: {
        cup: [
          ["A1", "A2"],
          ["C1", "D2"],
          ["B1", "B2"],
          ["D1", "C2"],
        ],
      },
    });
  });
});
