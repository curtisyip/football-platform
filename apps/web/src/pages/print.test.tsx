import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_USER, json, renderAt, stubApi } from "@/test-utils";

const T = "0193f4a2-7c1e-7000-8000-0000000000aa";
const U9 = "0193f4a2-7c1e-7000-8000-0000000000dd";
const uuid = (n: number) => `0193f4a2-7c1e-7000-8000-${String(n).padStart(12, "0")}`;

const fixture = (n: number, home: string, away: string, over: Record<string, unknown> = {}) => ({
  id: uuid(n),
  ageGroupId: U9,
  ageGroupName: "U9",
  stage: "POOL",
  poolName: "A",
  label: `Pool A, round ${n}`,
  sequence: n,
  home: { id: uuid(100 + n), name: home },
  away: { id: uuid(200 + n), name: away },
  winner: null,
  status: "awaiting",
  startedAt: null,
  matchDay: "2027-01-16",
  placement: null,
  lastChange: null,
  notices: [],
  resultVersion: 0,
  result: null,
  flags: [],
  ...over,
});
const placement = (time: string) => ({
  pitchId: uuid(900),
  pitchName: "Pitch 1",
  venueName: "Park",
  startsAt: `2027-01-15T${time === "09:00" ? "20" : "21"}:00:00.000Z`,
  date: "2027-01-16",
  time,
});

afterEach(() => vi.unstubAllGlobals());

describe("print-friendly page (K1; decision 0016)", () => {
  it("prints the match sheet in play order with score boxes, and the standings", async () => {
    stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/tournaments/${T}/desk`]: json(200, {
        tournament: { id: T, name: "Elite Cup", forfeitGoals: 3, poolShootOuts: false },
        access: "organiser",
        ageGroups: [{ id: U9, name: "U9" }],
        fixtures: [
          fixture(2, "Kauri Park", "Northcote", { placement: placement("10:00") }),
          fixture(1, "Harbourside", "Lakeside", {
            placement: placement("09:00"),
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
          }),
        ],
      }),
      [`GET /api/tournaments/${T}/age-groups/${U9}/standings`]: json(200, {
        ageGroupId: U9,
        pools: [
          {
            poolId: uuid(50),
            poolName: "A",
            groupName: "Pool A",
            complete: false,
            unresolvedTies: [],
            rows: [
              {
                team: { id: uuid(101), name: "Harbourside" },
                withdrawn: false,
                position: 1,
                tied: false,
                separatedBy: "points",
                played: 1,
                won: 1,
                drawn: 0,
                lost: 0,
                goalsFor: 2,
                goalsAgainst: 1,
                goalDifference: 1,
                points: 3,
              },
            ],
          },
        ],
      }),
    });
    renderAt(`/tournaments/${T}/age-groups/${U9}/print`);
    expect(await screen.findByRole("heading", { name: "Elite Cup: U9" })).toBeInTheDocument();
    // No app navigation on a printed page.
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    const sheet = screen.getByRole("table", { name: "Sat 16 Jan" });
    const rows = within(sheet).getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent("09:00Pitch 1Pool A, round 1Harbourside21Lakeside");
    expect(within(rows[1] as HTMLElement).getByLabelText("Home score")).toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).getByLabelText("Away score")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Pool A (not final)" })).toHaveTextContent(
      "1Harbourside11002113",
    );
    expect(screen.getByRole("button", { name: "Print or save as PDF" })).toBeInTheDocument();
  });
});
