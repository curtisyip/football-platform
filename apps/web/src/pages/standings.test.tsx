import { poolsCupPlateTemplate } from "@football/engine";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_USER, json, renderAt, sentBody, stubApi } from "@/test-utils";

const T = "0193f4a2-7c1e-7000-8000-0000000000aa";
const A = "0193f4a2-7c1e-7000-8000-0000000000dd";
const P = "0193f4a2-7c1e-7000-8000-0000000000ee";
const BASE = `/api/tournaments/${T}/age-groups/${A}`;
const uuid = (n: number) => `0193f4a2-7c1e-7000-8000-${String(n).padStart(12, "0")}`;

const ageGroup = {
  id: A,
  name: "U10",
  teamCap: 16,
  format: "POOLS_4X4_CUP8_PLATE8",
  standingsPublic: true,
  tournament: { id: T, name: "Elite Cup" },
  drawLockedAt: "2026-12-17T08:00:00.000Z",
  structure: poolsCupPlateTemplate(),
  customStructure: false,
  matchDays: [],
  fixtures: [],
  pools: [{ id: P, name: "A" }],
  teams: [],
};
const row = (
  n: number,
  name: string,
  position: number,
  points: number,
  over: Record<string, unknown> = {},
) => ({
  team: { id: uuid(n), name },
  withdrawn: false,
  position,
  tied: false,
  separatedBy: "points",
  played: 3,
  won: 0,
  drawn: 0,
  lost: 0,
  goalsFor: 3,
  goalsAgainst: 3,
  goalDifference: 0,
  points,
  ...over,
});
const tiedRows = [
  row(1, "Harbourside", 1, 9),
  row(2, "Lakeside", 2, 4, { tied: true, separatedBy: null }),
  row(3, "Kauri Park", 2, 4, { tied: true, separatedBy: null }),
  row(4, "Northcote", 4, 0, { goalDifference: -6 }),
];
const standings = (rows: unknown[], complete: boolean, ties: unknown[][] = []) => ({
  ageGroupId: A,
  pools: [{ poolId: P, poolName: "A", groupName: "Pool A", complete, rows, unresolvedTies: ties }],
});
const TIE = [
  { id: uuid(2), name: "Lakeside" },
  { id: uuid(3), name: "Kauri Park" },
];

afterEach(() => vi.unstubAllGlobals());

function stub(body: unknown, extra: Record<string, () => Response> = {}) {
  return stubApi({
    "GET /api/auth/me": json(200, TEST_USER),
    [`GET ${BASE}`]: json(200, ageGroup),
    [`GET ${BASE}/standings`]: json(200, body),
    [`GET ${BASE}/bracket`]: json(200, { ageGroupId: A, brackets: [], placings: [] }),
    "GET /api/clubs": json(200, []),
    ...extra,
  });
}

describe("standings (H1)", () => {
  it("shows each pool's table with shared positions and what separated teams", async () => {
    stub(
      standings(
        [
          row(1, "Harbourside", 1, 3, { separatedBy: "h2h-points", played: 1, goalDifference: 3 }),
          row(2, "Lakeside", 2, 3, { separatedBy: "h2h-points", played: 1, goalDifference: 1 }),
          row(3, "Kauri Park", 3, 0, { withdrawn: true, played: 1, goalDifference: -1 }),
          row(4, "Northcote", 4, 0, { played: 1, goalDifference: -3 }),
        ],
        false,
      ),
    );
    renderAt(`/tournaments/${T}/age-groups/${A}`);
    const table = await screen.findByRole("table", { name: "Pool A standings" });
    expect(screen.getByRole("heading", { name: "Pool A · 2 of 6 results" })).toBeInTheDocument();
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent(/^1Harbourside.*on head-to-head points.*\+33$/);
    expect(rows[2]).toHaveTextContent("Withdrawn");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("asks the organiser to order a tie once the pool is complete, and saves it", async () => {
    const decided = standings(
      [
        row(1, "Harbourside", 1, 9),
        row(3, "Kauri Park", 2, 4, { separatedBy: "manual" }),
        row(2, "Lakeside", 3, 4, { separatedBy: "manual" }),
        row(4, "Northcote", 4, 0),
      ],
      true,
    );
    const fetchMock = stub(standings(tiedRows, true, [TIE]), {
      [`PUT ${BASE}/pools/${P}/tie-decision`]: json(200, decided),
    });
    renderAt(`/tournaments/${T}/age-groups/${A}`);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("2 teams in Pool A are level after every tiebreaker.");
    const table = screen.getByRole("table", { name: "Pool A standings" });
    expect(within(table).getAllByRole("row")[2]).toHaveTextContent(/^2=Lakeside/);

    const user = userEvent.setup();
    await user.click(within(alert).getByRole("button", { name: "Move Kauri Park up" }));
    await user.click(within(alert).getByRole("button", { name: "Save this order" }));
    expect(await screen.findAllByText("by the organiser's decision")).toHaveLength(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(sentBody(fetchMock, "PUT", `${BASE}/pools/${P}/tie-decision`)).toEqual({
      order: [uuid(3), uuid(2)],
    });
  });

  it("does not ask while the pool still has matches to play", async () => {
    stub(standings(tiedRows, false, [TIE]));
    renderAt(`/tournaments/${T}/age-groups/${A}`);
    await screen.findByRole("table", { name: "Pool A standings" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
