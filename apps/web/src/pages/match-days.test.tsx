import { groupFinalTemplate } from "@football/engine";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_USER, json, renderAt, sentBody, stubApi } from "@/test-utils";

// Match days (decision 0012 §7): the organiser dates each round and each stage's matches.

const T = "0193f4a2-7c1e-7000-8000-0000000000aa";
const A = "0193f4a2-7c1e-7000-8000-0000000000dd";
const BASE = `/api/tournaments/${T}/age-groups/${A}`;
const PAGE = `/tournaments/${T}/age-groups/${A}`;
const uuid = (n: number) => `0193f4a2-7c1e-7000-8000-${String(n).padStart(12, "0")}`;

const slot = (key: string, label: string, ids: number[], over: Record<string, unknown> = {}) => ({
  key,
  stage: key.startsWith("GROUP") ? "Group" : "Final",
  label,
  fixtureIds: ids.map(uuid),
  date: null,
  mixed: false,
  ...over,
});
const ageGroup = (over: Record<string, unknown> = {}) => ({
  id: A,
  name: "U10",
  teamCap: 16,
  format: "GROUP_ROUND_ROBIN_FINAL",
  standingsPublic: true,
  tournament: { id: T, name: "APL" },
  drawLockedAt: "2026-02-01T00:00:00.000Z",
  structure: groupFinalTemplate(4),
  customStructure: false,
  matchDays: [
    slot("GROUP:R1", "Pool A, round 1", [1, 2], { date: "2026-02-15" }),
    slot("GROUP:R2", "Pool A, round 2", [3, 4], { mixed: true }),
    slot("FINAL:Final", "Final", [7]),
  ],
  fixtures: [],
  pools: [{ id: uuid(500), name: "A" }],
  teams: [],
  ...over,
});

afterEach(() => vi.unstubAllGlobals());

function stub(extra: Record<string, () => Response> = {}) {
  return stubApi({
    "GET /api/auth/me": json(200, TEST_USER),
    [`GET ${BASE}`]: json(200, ageGroup()),
    "GET /api/clubs": json(200, []),
    [`GET /api/tournaments/${T}`]: json(200, {}),
    [`GET ${BASE}/standings`]: json(200, { ageGroupId: A, pools: [] }),
    [`GET ${BASE}/bracket`]: json(200, { ageGroupId: A, brackets: [], placings: [] }),
    ...extra,
  });
}

describe("match days (decision 0012 §7)", () => {
  it("lists each round and stage with its day, and saves a day with its warning", async () => {
    const saved = ageGroup();
    const fetchMock = stub({
      [`PUT ${BASE}/match-days`]: json(200, {
        ageGroup: saved,
        warnings: [
          {
            code: "outside-tournament-dates",
            message: "2026-04-05 is outside the tournament's dates (2026-02-15 to 2026-03-29).",
          },
        ],
      }),
    });
    renderAt(PAGE);
    const user = userEvent.setup();
    await screen.findByRole("heading", { name: "Match days" });
    const s = within(screen.getByRole("region", { name: "Match days" }));
    expect(s.getByText(/\(2 matches\) · Sun 15 Feb/)).toBeInTheDocument();
    expect(s.getByText(/\(2 matches\) · Different days/)).toBeInTheDocument();
    expect(s.getByText(/\(1 match\) · No date yet/)).toBeInTheDocument();

    const final = s.getByLabelText(/^Final/);
    await user.type(final, "2026-04-05");
    const row = final.closest("li")!;
    await user.click(within(row as HTMLElement).getByRole("button", { name: "Save" }));
    expect(await s.findByText(/outside the tournament's dates/)).toBeInTheDocument();
    expect(sentBody(fetchMock, "PUT", `${BASE}/match-days`)).toEqual({
      fixtureIds: [uuid(7)],
      date: "2026-04-05",
    });
  });

  it("clears a round's day", async () => {
    const fetchMock = stub({
      [`PUT ${BASE}/match-days`]: json(200, { ageGroup: ageGroup(), warnings: [] }),
    });
    renderAt(PAGE);
    const user = userEvent.setup();
    await screen.findByRole("heading", { name: "Match days" });
    const row = screen.getByLabelText(/^Pool A, round 1/).closest("li") as HTMLElement;
    await user.click(within(row).getByRole("button", { name: "Clear" }));
    expect(sentBody(fetchMock, "PUT", `${BASE}/match-days`)).toEqual({
      fixtureIds: [uuid(1), uuid(2)],
      date: null,
    });
  });

  it("is not shown before the draw is locked", async () => {
    stub({ [`GET ${BASE}`]: json(200, ageGroup({ drawLockedAt: null, matchDays: [] })) });
    renderAt(PAGE);
    await screen.findByRole("heading", { name: "How it's played" });
    expect(screen.queryByRole("heading", { name: "Match days" })).not.toBeInTheDocument();
  });
});
