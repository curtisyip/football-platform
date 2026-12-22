import { poolsCupPlateTemplate } from "@football/engine";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_USER, json, renderAt, sentBody, stubApi } from "@/test-utils";

const T = "0193f4a2-7c1e-7000-8000-0000000000aa";
const A = "0193f4a2-7c1e-7000-8000-0000000000dd";
const BASE = `/api/tournaments/${T}/age-groups/${A}`;
const PAGE = `/tournaments/${T}/age-groups/${A}`;
const uuid = (n: number) => `0193f4a2-7c1e-7000-8000-${String(n).padStart(12, "0")}`;
const POOLS = ["A", "B", "C", "D"].map((name, i) => ({ id: uuid(100 + i), name }));

// 16 teams, four per pool: "A1" is Pool A position 1, and so on.
const TEAMS = POOLS.flatMap((pool) =>
  [1, 2, 3, 4].map((position) => ({
    id: uuid(200 + POOLS.indexOf(pool) * 10 + position),
    name: `${pool.name}${position}`,
    club: {
      id: uuid(300 + POOLS.indexOf(pool) * 10 + position),
      name: `Club ${pool.name}${position}`,
    },
    status: "CONFIRMED",
    seed: null,
    contactName: null,
    contactEmail: null,
    contactPhone: null,
    poolId: pool.id,
    position,
  })),
);
const byName = (name: string) => TEAMS.find((t) => t.name === name) ?? TEAMS[0];

const fixture = (n: number, home: string, away: string, round: number, flags: string[] = []) => ({
  id: uuid(400 + n),
  stage: "POOL",
  poolId: byName(home)?.poolId,
  round,
  sequence: n,
  label: `Pool ${home[0]}, round ${round}`,
  home: { id: byName(home)?.id, name: home },
  away: { id: byName(away)?.id, name: away },
  flags,
});

const ageGroup = (over: Record<string, unknown> = {}) => ({
  id: A,
  name: "U10",
  teamCap: 16,
  format: "POOLS_4X4_CUP8_PLATE8",
  standingsPublic: true,
  tournament: { id: T, name: "Elite Cup" },
  drawLockedAt: null,
  structure: poolsCupPlateTemplate(),
  customStructure: false,
  matchDays: [],
  fixtures: [],
  pools: POOLS,
  teams: TEAMS,
  ...over,
});
const LOCKED = ageGroup({
  drawLockedAt: "2026-12-17T08:00:00.000Z",
  structure: poolsCupPlateTemplate(),
  customStructure: false,
  matchDays: [],
  fixtures: [fixture(1, "A1", "A2", 1), fixture(2, "A3", "A4", 1), fixture(3, "A1", "A3", 2)],
});

afterEach(() => vi.unstubAllGlobals());

function stub(detail: unknown, extra: Record<string, () => Response> = {}) {
  return stubApi({
    "GET /api/auth/me": json(200, TEST_USER),
    [`GET ${BASE}`]: json(200, detail),
    "GET /api/clubs": json(200, []),
    [`GET /api/tournaments/${T}`]: json(200, {}),
    [`GET ${BASE}/standings`]: json(200, { ageGroupId: A, pools: [] }),
    [`GET ${BASE}/bracket`]: json(200, { ageGroupId: A, brackets: [], placings: [] }),
    ...extra,
  });
}

const drawSection = () =>
  screen.getByRole("heading", { name: "Draw" }).parentElement as HTMLElement;

describe("locking the draw (D4, E1)", () => {
  it("shows why the draw cannot be locked yet", async () => {
    stub(ageGroup(), {
      [`GET ${BASE}/draw/lock-preview`]: json(200, {
        ready: false,
        problems: ["Pool B has 3 of 4 teams.", "1 confirmed team is not in a pool."],
        warnings: [],
        fixtures: [],
      }),
    });
    renderAt(PAGE);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Review and lock" }));
    const alert = await within(drawSection()).findByRole("alert");
    expect(alert).toHaveTextContent("Pool B has 3 of 4 teams.");
    expect(alert).toHaveTextContent("1 confirmed team is not in a pool.");
    expect(screen.queryByRole("button", { name: "Lock draw" })).not.toBeInTheDocument();
  });

  it("previews the fixtures and warnings, then locks and lists the fixtures by round", async () => {
    const fetchMock = stub(ageGroup(), {
      [`GET ${BASE}/draw/lock-preview`]: json(200, {
        ready: true,
        problems: [],
        warnings: ["Pool A has 2 Club X teams: A1, A2."],
        fixtures: [
          { label: "Pool A, round 1", home: "A1", away: "A2" },
          { label: "Pool A, round 1", home: "A3", away: "A4" },
        ],
      }),
      [`POST ${BASE}/draw/lock`]: json(200, { ageGroup: LOCKED, warnings: [] }),
    });
    renderAt(PAGE);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Review and lock" }));
    expect(await screen.findByText("Pool A has 2 Club X teams: A1, A2.")).toBeInTheDocument();
    expect(screen.getByText(/creates 2 fixtures/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Lock draw" }));

    expect(
      await within(drawSection()).findByText(/Locked .* 3 pool fixtures, then the Cup and Plate\./),
    ).toBeInTheDocument();
    expect(sentBody(fetchMock, "POST", `${BASE}/draw/lock`)).toEqual({});
    const fixtures = screen.getByRole("heading", { name: "Fixtures (3)" })
      .parentElement as HTMLElement;
    expect(within(fixtures).getByRole("heading", { name: "Round 1" })).toBeInTheDocument();
    expect(within(fixtures).getByRole("heading", { name: "Round 2" })).toBeInTheDocument();
    expect(
      within(fixtures)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["Pool AA1 v A2", "Pool AA3 v A4", "Pool AA1 v A3"]);
  });
});

describe("after lock (D4; decision 0005)", () => {
  it("makes pools read-only and hides adding teams", async () => {
    stub(LOCKED);
    renderAt(PAGE);
    await screen.findByRole("heading", { name: "Fixtures (3)" });
    const menu = screen.getByRole("navigation", { name: "Sections" });
    expect(
      within(menu)
        .getAllByRole("link")
        .map((l) => l.getAttribute("href")),
    ).toEqual([
      "#structure-heading",
      "#draw-heading",
      "#pools-heading",
      "#standings-heading",
      "#brackets-heading",
      "#fixtures-heading",
      "#teams-heading",
    ]);
    expect(within(menu).getByRole("link", { name: "Cup and Plate" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Pool for A1")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^Not in a pool/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add team" })).not.toBeInTheDocument();
  });

  it("flags fixtures of a withdrawn team and keeps it in its pool", async () => {
    stub({
      ...LOCKED,
      teams: TEAMS.map((t) => (t.name === "A2" ? { ...t, status: "WITHDRAWN" } : t)),
      fixtures: [fixture(1, "A1", "A2", 1, ["withdrawn-team"]), fixture(2, "A3", "A4", 1)],
    });
    renderAt(PAGE);
    const fixtures = (await screen.findByRole("heading", { name: "Fixtures (2)" }))
      .parentElement as HTMLElement;
    const [first, second] = within(fixtures).getAllByRole("listitem");
    expect(first).toHaveTextContent("Withdrawn team");
    expect(second).not.toHaveTextContent("Withdrawn team");
    const poolA = screen.getByRole("heading", { name: /^Pool A \(/ }).parentElement as HTMLElement;
    expect(within(poolA).getByText("Withdrawn")).toBeInTheDocument();
  });

  it("previews a swap and only changes it on confirm", async () => {
    const fetchMock = stub(LOCKED, {
      [`POST ${BASE}/draw/swap-preview`]: json(200, {
        summary: "A1 moves from Pool A to Pool B, and B1 from Pool B to Pool A.",
        removed: [{ label: "Pool A, round 1", home: "A1", away: "A2" }],
        added: [{ label: "Pool A, round 1", home: "B1", away: "A2" }],
        scheduledAffected: 0,
        resultsAffected: 0,
        warnings: [],
      }),
      [`POST ${BASE}/draw/swap`]: json(200, { ageGroup: LOCKED, warnings: [] }),
    });
    renderAt(PAGE);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Swap two teams" }));
    await user.selectOptions(screen.getByLabelText("Team"), "Pool A: A1");
    const other = screen.getByLabelText("Swap with");
    // Only teams from other pools can be chosen.
    expect(within(other).queryByRole("option", { name: "Pool A: A2" })).not.toBeInTheDocument();
    await user.selectOptions(other, "Pool B: B1");
    await user.click(screen.getByRole("button", { name: "Preview swap" }));

    expect(
      await screen.findByText("A1 moves from Pool A to Pool B, and B1 from Pool B to Pool A."),
    ).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([p]) => p === `${BASE}/draw/swap`)).toBe(false);
    await user.click(screen.getByRole("button", { name: "Confirm swap" }));
    await screen.findByRole("button", { name: "Swap two teams" });
    expect(sentBody(fetchMock, "POST", `${BASE}/draw/swap`)).toEqual({
      teamAId: byName("A1")?.id,
      teamBId: byName("B1")?.id,
    });
  });

  it("unlocks only after the organiser confirms", async () => {
    const fetchMock = stub(LOCKED, {
      [`POST ${BASE}/draw/unlock`]: json(200, { ageGroup: ageGroup(), warnings: [] }),
    });
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    vi.stubGlobal("confirm", confirm);
    renderAt(PAGE);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Unlock draw" }));
    expect(fetchMock.mock.calls.some(([p]) => p === `${BASE}/draw/unlock`)).toBe(false);
    await user.click(screen.getByRole("button", { name: "Unlock draw" }));
    expect(await screen.findByRole("button", { name: "Review and lock" })).toBeInTheDocument();
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Its 3 fixtures will be deleted"));
  });
});
