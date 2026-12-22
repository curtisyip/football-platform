import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deskSaveTiming } from "@/lib/desk";
import { TEST_USER, json, renderAt, stubApi } from "@/test-utils";

const T = "0193f4a2-7c1e-7000-8000-0000000000aa";
const U9 = "0193f4a2-7c1e-7000-8000-0000000000dd";
const uuid = (n: number) => `0193f4a2-7c1e-7000-8000-${String(n).padStart(12, "0")}`;
const PAGE = `/tournaments/${T}/desk`;

const fixture = (n: number, home: string, away: string, over: Record<string, unknown> = {}) => ({
  id: uuid(n),
  ageGroupId: U9,
  ageGroupName: "U9",
  stage: "POOL",
  poolName: "A",
  label: "Pool A, round 1",
  sequence: n,
  home: { id: uuid(100 + n), name: home },
  away: { id: uuid(200 + n), name: away },
  winner: null,
  status: "awaiting",
  startedAt: null,
  matchDay: null,
  placement: null,
  lastChange: null,
  notices: [],
  resultVersion: 0,
  result: null,
  flags: [],
  ...over,
});
const FINISHED = {
  status: "finished",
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
};
const view = (fixtures: unknown[], poolShootOuts = false) => ({
  tournament: { id: T, name: "Elite Cup", forfeitGoals: 3, poolShootOuts },
  access: "desk",
  ageGroups: [{ id: U9, name: "U9" }],
  fixtures,
});
const resultUrl = (n: number) => `/api/tournaments/${T}/fixtures/${uuid(n)}/result`;
const bodiesTo = (fetchMock: ReturnType<typeof stubApi>, path: string) =>
  fetchMock.mock.calls
    .filter(([p, init]) => p === path && init?.method === "PUT")
    .map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>);

const original = { ...deskSaveTiming };
beforeEach(() => {
  deskSaveTiming.retryDelaysMs = [5, 5, 5];
});
afterEach(() => {
  Object.assign(deskSaveTiming, original);
  localStorage.clear();
  vi.unstubAllGlobals();
});

function stub(
  fixtures: unknown[],
  extra: Record<string, (init: RequestInit | undefined) => Response> = {},
) {
  return stubApi({
    "GET /api/auth/me": json(200, { ...TEST_USER, role: "DESK" }),
    [`GET /api/tournaments/${T}/desk`]: json(200, view(fixtures)),
    ...extra,
  });
}
const row = (name: RegExp) => screen.getByRole("listitem", { name });

describe("finding a match (G1)", () => {
  it("shows matches awaiting a result, filtered by team, and all matches on request", async () => {
    stub([fixture(1, "Harbourside", "Lakeside"), fixture(2, "Kauri Park", "Northcote", FINISHED)]);
    renderAt(PAGE);
    expect(await screen.findByText("Showing 1 of 2 matches")).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByLabelText("Awaiting result only"));
    expect(screen.getByText("Showing 2 of 2 matches")).toBeInTheDocument();
    expect(
      within(row(/Kauri Park v Northcote/)).getByText("Kauri Park 2-1 Northcote"),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText("Team"), "kauri");
    expect(screen.getByText("Showing 1 of 2 matches")).toBeInTheDocument();
  });
});

describe("a tidy desk", () => {
  it("groups matches by age group and folds away knockouts still waiting for their teams", async () => {
    const U10 = uuid(900);
    const sf = fixture(3, "Winner Cup QF1", "Winner Cup QF2", {
      stage: "CUP",
      label: "Cup SF1",
      home: { id: null, name: "Winner Cup QF1" },
      away: { id: null, name: "Winner Cup QF2" },
    });
    stubApi({
      "GET /api/auth/me": json(200, { ...TEST_USER, role: "DESK" }),
      [`GET /api/tournaments/${T}/desk`]: json(200, {
        ...view([
          fixture(1, "Harbourside", "Lakeside"),
          fixture(2, "Kauri Park", "Northcote", { ageGroupId: U10, ageGroupName: "U10" }),
          sf,
        ]),
        ageGroups: [
          { id: U9, name: "U9" },
          { id: U10, name: "U10" },
        ],
      }),
    });
    renderAt(PAGE);
    const u9 = await screen.findByRole("region", { name: "U9 (2)" });
    expect(within(u9).getByRole("listitem", { name: /Harbourside v Lakeside/ })).toBeVisible();
    const waiting = within(u9).getByText("1 match waiting for earlier results");
    expect(within(u9).getByRole("listitem", { name: /Cup SF1/ })).not.toBeVisible();
    await userEvent.setup().click(waiting);
    expect(within(u9).getByRole("listitem", { name: /Cup SF1/ })).toBeVisible();
    const u10 = screen.getByRole("region", { name: "U10 (1)" });
    expect(within(u10).getByRole("listitem", { name: /Kauri Park v Northcote/ })).toBeVisible();
  });
});

describe("shoot-outs in pool matches (decision 0011 §4)", () => {
  it("asks who won the shoot-out after a level pool score, and saves it", async () => {
    const saved = fixture(1, "Harbourside", "Lakeside", {
      ...FINISHED,
      result: {
        ...FINISHED.result,
        homeGoals: 0,
        awayGoals: 0,
        decidedBy: "PENALTIES",
        homePenalties: 4,
        awayPenalties: 3,
      },
    });
    const fetchMock = stubApi({
      "GET /api/auth/me": json(200, { ...TEST_USER, role: "DESK" }),
      [`GET /api/tournaments/${T}/desk`]: json(
        200,
        view([fixture(1, "Harbourside", "Lakeside")], true),
      ),
      [`PUT ${resultUrl(1)}`]: json(200, { fixture: saved, cleared: [], replayed: false }),
    });
    renderAt(PAGE);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Enter score" }));
    await user.keyboard("0");
    await user.type(screen.getByLabelText("Lakeside"), "0");
    await user.click(screen.getByRole("button", { name: "Save score" }));
    expect(
      screen.getByText("Enter both scores and the penalty shoot-out score as whole numbers."),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText("Harbourside penalties"), "4");
    await user.type(screen.getByLabelText("Lakeside penalties"), "3");
    await user.click(screen.getByRole("button", { name: "Save score" }));

    expect(await within(row(/Harbourside v Lakeside/)).findByText("Saved")).toBeInTheDocument();
    expect(bodiesTo(fetchMock, resultUrl(1))[0]?.change).toEqual({
      kind: "score",
      homeGoals: 0,
      awayGoals: 0,
      decidedBy: "PENALTIES",
      homePenalties: 4,
      awayPenalties: 3,
    });
  });

  it("does not ask for a shoot-out when the tournament plays draws", async () => {
    stub([fixture(1, "Harbourside", "Lakeside")]);
    renderAt(PAGE);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Enter score" }));
    await user.keyboard("1");
    await user.type(screen.getByLabelText("Lakeside"), "1");
    expect(screen.queryByLabelText("Harbourside penalties")).not.toBeInTheDocument();
  });
});

describe("entering a score (G2, G5)", () => {
  it("saves in three taps with a save key and the version it was based on", async () => {
    const saved = fixture(1, "Harbourside", "Lakeside", {
      ...FINISHED,
      result: { ...FINISHED.result, homeGoals: 3, awayGoals: 0 },
    });
    const fetchMock = stub([fixture(1, "Harbourside", "Lakeside")], {
      [`PUT ${resultUrl(1)}`]: json(200, { fixture: saved, cleared: [], replayed: false }),
    });
    renderAt(PAGE);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Enter score" }));
    await user.keyboard("3"); // the home score has focus
    await user.type(screen.getByLabelText("Lakeside"), "0");
    await user.click(screen.getByRole("button", { name: "Save score" }));

    expect(await within(row(/Harbourside v Lakeside/)).findByText("Saved")).toBeInTheDocument();
    expect(
      within(row(/Harbourside v Lakeside/)).getByText("Harbourside 3-0 Lakeside"),
    ).toBeInTheDocument();
    const [body] = bodiesTo(fetchMock, resultUrl(1));
    expect(body).toEqual({
      saveKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
      expectedVersion: 0,
      change: { kind: "score", homeGoals: 3, awayGoals: 0 },
    });
  });

  it("asks for both scores before saving", async () => {
    const fetchMock = stub([fixture(1, "Harbourside", "Lakeside")]);
    renderAt(PAGE);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Enter score" }));
    await user.keyboard("3");
    await user.click(screen.getByRole("button", { name: "Save score" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter both scores");
    expect(bodiesTo(fetchMock, resultUrl(1))).toEqual([]);
  });

  it("retries a failed save, keeps it on screen, and retries with the same key on request", async () => {
    let calls = 0;
    const saved = fixture(1, "Harbourside", "Lakeside", FINISHED);
    const fetchMock = stub([fixture(1, "Harbourside", "Lakeside")], {
      [`PUT ${resultUrl(1)}`]: () => {
        calls += 1;
        if (calls <= 4) throw new TypeError("Failed to fetch");
        return Response.json({ fixture: saved, cleared: [], replayed: false });
      },
    });
    renderAt(PAGE);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Enter score" }));
    await user.keyboard("2");
    await user.type(screen.getByLabelText("Lakeside"), "1");
    await user.click(screen.getByRole("button", { name: "Save score" }));

    // One try and three automatic retries, then it waits for the desk.
    const unsaved = await screen.findByRole("region", { name: "Not saved (1)" });
    expect(
      within(unsaved).getByText("U9 Pool A, round 1: Harbourside 2-1 Lakeside"),
    ).toBeInTheDocument();
    expect(await within(unsaved).findByText(/Check the connection/)).toBeInTheDocument();
    expect(screen.getByText("No connection")).toBeInTheDocument();
    expect(calls).toBe(4);
    expect(JSON.parse(localStorage.getItem(`football-desk-entries:${T}`) ?? "{}")).toHaveProperty(
      uuid(1),
    );

    await user.click(within(unsaved).getByRole("button", { name: "Retry" }));
    expect(await within(row(/Harbourside v Lakeside/)).findByText("Saved")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /Not saved/ })).not.toBeInTheDocument();
    expect(screen.queryByText("No connection")).not.toBeInTheDocument();
    expect(new Set(bodiesTo(fetchMock, resultUrl(1)).map((b) => b.saveKey)).size).toBe(1);
    expect(localStorage.getItem(`football-desk-entries:${T}`)).toBeNull();
  });

  it("shows a refusal at once, without retrying, and the result that is there now", async () => {
    let calls = 0;
    const current = fixture(1, "Harbourside", "Lakeside", FINISHED);
    stub([fixture(1, "Harbourside", "Lakeside")], {
      [`PUT ${resultUrl(1)}`]: () => {
        calls += 1;
        return Response.json(
          {
            message: "This match was changed while you were entering it.",
            code: "result-changed",
            fixture: current,
          },
          { status: 409 },
        );
      },
    });
    renderAt(PAGE);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Enter score" }));
    await user.keyboard("0");
    await user.type(screen.getByLabelText("Lakeside"), "0");
    await user.click(screen.getByRole("button", { name: "Save score" }));
    const unsaved = await screen.findByRole("region", { name: "Not saved (1)" });
    expect(
      within(unsaved).getByText("This match was changed while you were entering it."),
    ).toBeInTheDocument();
    expect(within(unsaved).queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    expect(within(unsaved).getByText("Harbourside 2-1 Lakeside")).toBeInTheDocument();
    expect(calls).toBe(1);
  });

  it("brings back entries not confirmed before a reload", async () => {
    localStorage.setItem(
      `football-desk-entries:${T}`,
      JSON.stringify({
        [uuid(1)]: {
          fixtureId: uuid(1),
          summary: "U9 Pool A, round 1: Harbourside 5-0 Lakeside",
          change: { kind: "score", homeGoals: 5, awayGoals: 0 },
          saveKey: "0193f4a2-7c1e-7000-8000-00000000beef",
          expectedVersion: 0,
          state: "saving",
        },
      }),
    );
    const fetchMock = stub([fixture(1, "Harbourside", "Lakeside")], {
      [`PUT ${resultUrl(1)}`]: json(200, {
        fixture: fixture(1, "Harbourside", "Lakeside", FINISHED),
        cleared: [],
        replayed: true,
      }),
    });
    renderAt(PAGE);
    const unsaved = await screen.findByRole("region", { name: "Not saved (1)" });
    expect(within(unsaved).getByText(/Not confirmed before the page closed/)).toBeInTheDocument();
    expect(bodiesTo(fetchMock, resultUrl(1))).toEqual([]); // nothing sent by itself
    await userEvent.setup().click(within(unsaved).getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(bodiesTo(fetchMock, resultUrl(1))[0]?.saveKey).toBe(
      "0193f4a2-7c1e-7000-8000-00000000beef",
    );
  });
});

describe("forfeits and kick-off (G3)", () => {
  it("records which team forfeited", async () => {
    const fetchMock = stub([fixture(1, "Harbourside", "Lakeside")], {
      [`PUT ${resultUrl(1)}`]: json(200, {
        fixture: fixture(1, "Harbourside", "Lakeside", {
          status: "not-played",
          resultVersion: 1,
          result: {
            ...FINISHED.result,
            outcome: "FORFEIT",
            forfeitedBy: "AWAY",
            homeGoals: 3,
            awayGoals: 0,
          },
        }),
        cleared: [],
        replayed: false,
      }),
    });
    renderAt(PAGE);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Enter score" }));
    await user.click(screen.getByRole("button", { name: "Forfeit…" }));
    expect(screen.getByText("Which team forfeited? The other team wins 3-0.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Lakeside forfeited" }));
    expect(await screen.findByText("Not played (Lakeside forfeited)")).toBeInTheDocument();
    expect(bodiesTo(fetchMock, resultUrl(1))[0]?.change).toEqual({
      kind: "forfeit",
      forfeitedBy: "AWAY",
    });
  });

  it("marks a match as kicked off", async () => {
    const fetchMock = stub([fixture(1, "Harbourside", "Lakeside")], {
      [`PUT /api/tournaments/${T}/fixtures/${uuid(1)}/kick-off`]: json(
        200,
        fixture(1, "Harbourside", "Lakeside", {
          status: "in-progress",
          startedAt: "2027-01-16T21:00:00.000Z",
        }),
      ),
    });
    renderAt(PAGE);
    await userEvent.setup().click(await screen.findByRole("button", { name: "Kicked off" }));
    expect(await screen.findByText("In progress")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Undo kick-off" })).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.body === JSON.stringify({ started: true })),
    ).toBe(true);
  });
});

describe("corrections (G4)", () => {
  it("preview the standings change and apply against the previewed version", async () => {
    const corrected = fixture(1, "Harbourside", "Lakeside", {
      ...FINISHED,
      resultVersion: 3,
      result: { ...FINISHED.result, homeGoals: 0, awayGoals: 1 },
    });
    const fetchMock = stub([fixture(1, "Harbourside", "Lakeside", FINISHED)], {
      [`POST /api/tournaments/${T}/fixtures/${uuid(1)}/result-preview`]: json(200, {
        poolName: "A",
        groupName: "Pool A",
        currentVersion: 2,
        before: FINISHED.result,
        after: { ...FINISHED.result, homeGoals: 0, awayGoals: 1 },
        standingsChanges: [
          {
            team: { id: uuid(201), name: "Lakeside" },
            before: { position: 3, tied: false, points: 0 },
            after: { position: 1, tied: false, points: 3 },
          },
        ],
        completeBefore: false,
        completeAfter: false,
        bracketChanges: [],
        clears: [],
      }),
      [`PUT ${resultUrl(1)}`]: json(200, { fixture: corrected, cleared: [], replayed: false }),
    });
    renderAt(PAGE);
    const user = userEvent.setup();
    await user.click(await screen.findByLabelText("Awaiting result only"));
    await user.click(await screen.findByRole("button", { name: "Correct" }));
    const home = screen.getByLabelText("Harbourside");
    expect(home).toHaveValue("2");
    await user.clear(home);
    await user.type(home, "0");
    await user.clear(screen.getByLabelText("Lakeside"));
    await user.type(screen.getByLabelText("Lakeside"), "1");
    await user.click(screen.getByRole("button", { name: "Preview change" }));

    const preview = await screen.findByLabelText("Correction preview");
    expect(within(preview).getByText("Lakeside: 3 (0 pts) → 1 (3 pts)")).toBeInTheDocument();
    expect(bodiesTo(fetchMock, resultUrl(1))).toEqual([]);
    await user.click(within(preview).getByRole("button", { name: "Confirm correction" }));
    expect(await screen.findByText("Harbourside 0-1 Lakeside")).toBeInTheDocument();
    expect(bodiesTo(fetchMock, resultUrl(1))[0]).toMatchObject({
      expectedVersion: 2,
      change: { kind: "score", homeGoals: 0, awayGoals: 1 },
    });
  });
});

afterEach(cleanup);

describe("match days (decision 0012 §7)", () => {
  it("shows each match's day, in the order they are played, and filters by day", async () => {
    stub([
      fixture(1, "Harbourside", "Lakeside", { matchDay: "2026-03-01" }),
      fixture(2, "Kauri Park", "Northcote", { matchDay: "2026-02-22" }),
      fixture(3, "Takapuna", "Devonport"),
    ]);
    renderAt(PAGE);
    const user = userEvent.setup();
    const list = await screen.findByRole("list", { name: "U9 matches" });
    const items = within(list).getAllByRole("listitem");
    expect(items.map((i) => i.getAttribute("aria-label"))).toEqual([
      "U9 Pool A, round 1: Kauri Park v Northcote",
      "U9 Pool A, round 1: Harbourside v Lakeside",
      "U9 Pool A, round 1: Takapuna v Devonport",
    ]);
    expect(items[0]).toHaveTextContent("U9 · Sun 22 Feb · Pool A, round 1");
    await user.selectOptions(screen.getByLabelText("Match day"), "Sun 1 Mar");
    expect(screen.getByText("Showing 1 of 3 matches")).toBeInTheDocument();
    expect(row(/Harbourside v Lakeside/)).toBeInTheDocument();
  });

  it("shows each placed match's kick-off and pitch, in kick-off order (decision 0014)", async () => {
    const at = (time: string, pitchName: string) => ({
      matchDay: "2027-01-16",
      placement: {
        pitchId: "0193f4a2-7c1e-7000-8000-000000000301",
        pitchName,
        venueName: "Park",
        startsAt: `2027-01-15T${time === "09:00" ? "20" : "21"}:00:00.000Z`,
        date: "2027-01-16",
        time,
      },
    });
    stub([
      fixture(1, "Harbourside", "Lakeside", at("10:00", "Main")),
      fixture(2, "Kauri Park", "Northcote", at("09:00", "2")),
    ]);
    renderAt(PAGE);
    const list = await screen.findByRole("list", { name: "U9 matches" });
    const items = within(list).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("U9 · Sat 16 Jan · 09:00 · Pitch 2 · Pool A, round 1");
    expect(items[1]).toHaveTextContent("U9 · Sat 16 Jan · 10:00 · Main · Pool A, round 1");
  });

  it("offers no day filter when no match has a day", async () => {
    stub([fixture(1, "Harbourside", "Lakeside")]);
    renderAt(PAGE);
    await screen.findByRole("list", { name: "U9 matches" });
    expect(screen.queryByLabelText("Match day")).not.toBeInTheDocument();
  });
});
