import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_USER, json, renderAt, sentBody, stubApi } from "@/test-utils";

const T = "0193f4a2-7c1e-7000-8000-0000000000aa";
const A = "0193f4a2-7c1e-7000-8000-0000000000dd";
const uuid = (n: number) => `0193f4a2-7c1e-7000-8000-${String(n).padStart(12, "0")}`;
const BASE = `/api/tournaments/${T}/age-groups/${A}`;

const RESULT = {
  outcome: "PLAYED",
  forfeitedBy: null,
  homeGoals: 1,
  awayGoals: 1,
  decidedBy: "PENALTIES",
  homePenalties: 4,
  awayPenalties: 3,
};
const TWO_NIL = {
  ...RESULT,
  homeGoals: 2,
  awayGoals: 0,
  decidedBy: "NORMAL",
  homePenalties: null,
  awayPenalties: null,
};
const team = (n: number, name: string) => ({ id: uuid(n), name });
const placeholder = (name: string) => ({ id: null, name });
const knockout = (n: number, label: string, home: object, away: object, over: object = {}) => ({
  id: uuid(n),
  ageGroupId: A,
  ageGroupName: "U10",
  stage: "CUP",
  poolName: null,
  label,
  sequence: 24 + n,
  home,
  away,
  winner: null,
  status: "awaiting",
  startedAt: null,
  resultVersion: 0,
  result: null,
  flags: [],
  ...over,
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("brackets on the age group page (E2, E3)", () => {
  const ageGroup = {
    id: A,
    name: "U10",
    teamCap: 16,
    format: "POOLS_4X4_CUP8_PLATE8",
    standingsPublic: true,
    tournament: { id: T, name: "Elite Cup" },
    drawLockedAt: "2026-12-17T08:00:00.000Z",
    fixtures: [],
    pools: [],
    teams: [],
  };

  it("shows resolved teams, placeholders, penalties and final placings", async () => {
    stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET ${BASE}`]: json(200, ageGroup),
      [`GET ${BASE}/standings`]: json(200, { ageGroupId: A, pools: [] }),
      [`GET ${BASE}/bracket`]: json(200, {
        ageGroupId: A,
        brackets: [
          {
            bracket: "CUP",
            name: "Cup",
            fixtures: [
              knockout(1, "Cup QF1", team(1, "Harbourside"), team(2, "Lakeside"), {
                status: "finished",
                winner: "HOME",
                resultVersion: 1,
                result: RESULT,
              }),
              knockout(2, "Cup SF1", team(1, "Harbourside"), placeholder("Winner Cup QF2")),
              knockout(
                3,
                "Cup final",
                placeholder("Winner Cup SF1"),
                placeholder("Winner Cup SF2"),
              ),
            ],
          },
        ],
        placings: [
          { position: 1, team: null },
          { position: 2, team: null },
          { position: 3, team: team(9, "Kauri Park") },
        ],
      }),
    });
    renderAt(`/tournaments/${T}/age-groups/${A}`);
    const cup = await screen.findByRole("region", { name: "Cup" });
    const qf1 = within(cup).getByRole("listitem", { name: "Cup QF1: Harbourside v Lakeside" });
    expect(qf1).toHaveTextContent("(4-3 on penalties)");
    expect(
      within(cup).getByRole("listitem", { name: "Cup SF1: Harbourside v Winner Cup QF2" }),
    ).toBeInTheDocument();
    expect(within(cup).getByText("Winner Cup SF1")).toHaveClass("italic");
    const placings = screen.getByRole("region", { name: "Final placings" });
    expect(
      within(placings)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["1.Not decided yet", "2.Not decided yet", "3.Kauri Park"]);
  });
});

describe("placing matches after one group (decision 0011)", () => {
  it("lists the placing matches with no Cup rounds", async () => {
    stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET ${BASE}`]: json(200, {
        id: A,
        name: "Elite Group A",
        teamCap: 8,
        format: "GROUP_ROUND_ROBIN_PLACINGS",
        standingsPublic: true,
        tournament: { id: T, name: "Elite Cup" },
        drawLockedAt: "2026-12-17T08:00:00.000Z",
        fixtures: [],
        pools: [],
        teams: [],
      }),
      [`GET ${BASE}/standings`]: json(200, { ageGroupId: A, pools: [] }),
      [`GET ${BASE}/bracket`]: json(200, {
        ageGroupId: A,
        brackets: [
          {
            bracket: "CUP",
            name: "Placing matches",
            fixtures: [
              knockout(1, "Final", placeholder("1st in Pool A"), placeholder("2nd in Pool A")),
              knockout(2, "3rd place", team(3, "Kauri Park"), team(4, "Lakeside"), {
                status: "finished",
                winner: "AWAY",
                resultVersion: 1,
                result: { ...TWO_NIL, homeGoals: 0, awayGoals: 2 },
              }),
            ],
          },
        ],
        placings: [
          { position: 1, team: null },
          { position: 2, team: null },
          { position: 3, team: team(4, "Lakeside") },
          { position: 4, team: team(3, "Kauri Park") },
        ],
      }),
    });
    renderAt(`/tournaments/${T}/age-groups/${A}`);
    const section = await screen.findByRole("region", { name: "Placing matches" });
    expect(
      within(section).getByRole("listitem", { name: "Final: 1st in Pool A v 2nd in Pool A" }),
    ).toBeInTheDocument();
    expect(
      within(section).getByRole("listitem", { name: "3rd place: Kauri Park v Lakeside" }),
    ).toBeInTheDocument();
    expect(within(section).queryByText("Quarter-finals")).not.toBeInTheDocument();
    expect(
      within(screen.getByRole("navigation", { name: "Sections" })).getByRole("link", {
        name: "Placing matches",
      }),
    ).toHaveAttribute("href", "#brackets-heading");
  });
});

describe("knockouts at the desk (G3, E4)", () => {
  const view = (fixtures: unknown[]) => ({
    tournament: { id: T, name: "Elite Cup", forfeitGoals: 3, poolShootOuts: false },
    access: "organiser",
    ageGroups: [{ id: A, name: "U10" }],
    fixtures,
  });
  const resultUrl = (n: number) => `/api/tournaments/${T}/fixtures/${uuid(n)}/result`;

  it("offers no entry until both teams are known", async () => {
    stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/tournaments/${T}/desk`]: json(
        200,
        view([knockout(2, "Cup SF1", team(1, "Harbourside"), placeholder("Winner Cup QF2"))]),
      ),
    });
    renderAt(`/tournaments/${T}/desk`);
    const row = await screen.findByRole("listitem", {
      name: "U10 Cup SF1: Harbourside v Winner Cup QF2",
    });
    expect(within(row).getByText(/teams are not known yet/)).toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: "Enter score" })).not.toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: "Kicked off" })).not.toBeInTheDocument();
  });

  it("asks for the shoot-out when the score is level, and saves it", async () => {
    const qf = knockout(1, "Cup QF1", team(1, "Harbourside"), team(2, "Lakeside"));
    const saved = { ...qf, status: "finished", winner: "HOME", resultVersion: 1, result: RESULT };
    let current: object = qf; // the desk list is fetched again after a knockout save
    const fetchMock = stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/tournaments/${T}/desk`]: () => Response.json(view([current])),
      [`PUT ${resultUrl(1)}`]: () => {
        current = saved;
        return Response.json({ fixture: saved, cleared: [], replayed: false });
      },
    });
    renderAt(`/tournaments/${T}/desk`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Enter score" }));
    expect(screen.getByLabelText(/Decided in extra time/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Harbourside"), "1");
    await user.type(screen.getByLabelText("Lakeside"), "1");
    expect(screen.queryByLabelText(/Decided in extra time/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save score" }));
    expect(
      await screen.findByText(
        "Enter both scores and the penalty shoot-out score as whole numbers.",
      ),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText("Harbourside penalties"), "4");
    await user.type(screen.getByLabelText("Lakeside penalties"), "4");
    await user.click(screen.getByRole("button", { name: "Save score" }));
    expect(await screen.findByText("A penalty shoot-out cannot end level.")).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Lakeside penalties"));
    await user.type(screen.getByLabelText("Lakeside penalties"), "3");
    await user.click(screen.getByRole("button", { name: "Save score" }));
    expect(await screen.findByText("Harbourside go through.")).toBeInTheDocument();
    expect(sentBody(fetchMock, "PUT", resultUrl(1))).toMatchObject({
      change: {
        kind: "score",
        homeGoals: 1,
        awayGoals: 1,
        decidedBy: "PENALTIES",
        homePenalties: 4,
        awayPenalties: 3,
      },
    });
  });

  it("previews the knockout results a correction clears, and confirms them", async () => {
    const qf = knockout(1, "Cup QF1", team(1, "Harbourside"), team(2, "Lakeside"), {
      status: "finished",
      winner: "HOME",
      resultVersion: 1,
      result: TWO_NIL,
    });
    const saved = {
      ...qf,
      winner: "AWAY",
      resultVersion: 2,
      result: { ...TWO_NIL, homeGoals: 0, awayGoals: 2 },
    };
    let current: object = qf; // the desk list is fetched again after a knockout save
    const fetchMock = stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/tournaments/${T}/desk`]: () => Response.json(view([current])),
      [`POST /api/tournaments/${T}/fixtures/${uuid(1)}/result-preview`]: json(200, {
        poolName: null,
        currentVersion: 1,
        before: TWO_NIL,
        after: saved.result,
        standingsChanges: [],
        completeBefore: true,
        completeAfter: true,
        bracketChanges: [{ label: "Cup SF1 (home)", before: "Harbourside", after: "Lakeside" }],
        clears: [{ fixtureId: uuid(2), label: "Cup SF1", result: "Harbourside 3-1 Northcote" }],
      }),
      [`PUT ${resultUrl(1)}`]: () => {
        current = saved;
        return Response.json({ fixture: saved, cleared: [], replayed: false });
      },
    });
    renderAt(`/tournaments/${T}/desk`);
    const user = userEvent.setup();
    await user.click(await screen.findByLabelText("Awaiting result only"));
    await user.click(await screen.findByRole("button", { name: "Correct" }));
    await user.clear(screen.getByLabelText("Harbourside"));
    await user.type(screen.getByLabelText("Harbourside"), "0");
    await user.clear(screen.getByLabelText("Lakeside"));
    await user.type(screen.getByLabelText("Lakeside"), "2");
    await user.click(screen.getByRole("button", { name: "Preview change" }));
    const preview = await screen.findByLabelText("Correction preview");
    expect(
      await within(preview).findByText("Cup SF1 (home): Harbourside → Lakeside"),
    ).toBeInTheDocument();
    expect(within(preview).getByRole("alert")).toHaveTextContent(
      "Cup SF1: Harbourside 3-1 Northcote",
    );
    expect(within(preview).queryByText(/standings/)).not.toBeInTheDocument();
    await user.click(within(preview).getByRole("button", { name: "Confirm and clear them" }));
    expect(await screen.findByText("Lakeside go through.")).toBeInTheDocument();
    expect(sentBody(fetchMock, "PUT", resultUrl(1))).toMatchObject({
      expectedVersion: 1,
      confirmClears: [uuid(2)],
    });
  });
});
