import { poolsCupPlateTemplate, proposeDraw } from "@football/engine";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_USER, json, renderAt, sentBody, stubApi } from "@/test-utils";

const T = "0193f4a2-7c1e-7000-8000-0000000000aa";
const A = "0193f4a2-7c1e-7000-8000-0000000000dd";
const BASE = `/api/tournaments/${T}/age-groups/${A}`;
const uuid = (n: number) => `0193f4a2-7c1e-7000-8000-${String(n).padStart(12, "0")}`;
const POOLS = ["A", "B", "C", "D"].map((name, i) => ({ id: uuid(100 + i), name }));

// Eight seeded teams; Team 1 and Team 2 share a club.
const TEAMS = Array.from({ length: 8 }, (_, i) => ({
  id: uuid(i + 1),
  name: `Team ${i + 1}`,
  club: { id: uuid(i < 2 ? 500 : 500 + i), name: i < 2 ? "Harbourside" : `Club ${i}` },
  status: "CONFIRMED",
  seed: i + 1,
  contactName: null,
  contactEmail: null,
  contactPhone: null,
  poolId: null as string | null,
  position: null as number | null,
}));

const ageGroup = (teams: unknown[], drawLockedAt: string | null = null) => ({
  id: A,
  name: "U10",
  teamCap: 16,
  format: "POOLS_4X4_CUP8_PLATE8",
  standingsPublic: true,
  tournament: { id: T, name: "Elite Cup" },
  drawLockedAt,
  structure: poolsCupPlateTemplate(),
  customStructure: false,
  matchDays: [],
  fixtures: [] as unknown[],
  pools: POOLS,
  teams,
});

afterEach(() => vi.unstubAllGlobals());

function stub(body: unknown, extra: Record<string, () => Response> = {}) {
  return stubApi({
    "GET /api/auth/me": json(200, TEST_USER),
    [`GET ${BASE}`]: json(200, body),
    "GET /api/clubs": json(200, []),
    [`GET /api/tournaments/${T}`]: json(200, {}),
    ...extra,
  });
}

const expected = (drawNumber: number) =>
  proposeDraw(
    TEAMS.map((t) => ({ id: t.id, name: t.name, seed: t.seed })),
    ["A", "B", "C", "D"].map((name) => ({ name, capacity: 4 })),
    drawNumber,
  );

describe("the seeded draw (D2; decision 0013)", () => {
  it("shows the draw for a number, by pots, and saves exactly what was shown", async () => {
    const draw = expected(42);
    const placed = TEAMS.map((t) => {
      const p = draw.placements.find((x) => x.teamId === t.id);
      return {
        ...t,
        poolId: POOLS.find((x) => x.name === p?.poolName)?.id ?? null,
        position: p?.position ?? null,
      };
    });
    const fetchMock = stub(ageGroup(TEAMS), {
      [`POST ${BASE}/draw/make`]: json(200, { ageGroup: ageGroup(placed), warnings: [] }),
    });
    renderAt(`/tournaments/${T}/age-groups/${A}`);
    const user = userEvent.setup();
    await screen.findByText(/8 of 8 teams have a seed/);
    await user.type(screen.getByLabelText("Or a draw number"), "42");
    await user.click(screen.getByRole("button", { name: "Show this draw" }));

    const region = screen.getByRole("region", { name: "Proposed draw" });
    expect(within(region).getByText("Draw number 42")).toBeInTheDocument();
    const poolA = within(region).getByRole("heading", { name: "Pool A" })
      .parentElement as HTMLElement;
    const items = within(poolA)
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatch(/\(pot 1, seed [1-4]\)$/);
    expect(items[1]).toMatch(/\(pot 2, seed [5-8]\)$/);

    await user.click(within(region).getByRole("button", { name: "Use this draw" }));
    await screen.findByRole("button", { name: "Propose a draw" });
    expect(sentBody(fetchMock, "POST", `${BASE}/draw/make`)).toEqual({
      drawNumber: 42,
      placements: draw.placements.map((p) => ({
        teamId: p.teamId,
        poolId: POOLS.find((x) => x.name === p.poolName)?.id,
      })),
    });
    expect(screen.queryByRole("region", { name: "Proposed draw" })).not.toBeInTheDocument();
  });

  it("warns about the same club in a pool and the placements it replaces", async () => {
    // Teams in one pot never share a pool, so put Team 2 in pot 2 and find a number
    // that draws it into Team 1's pool.
    const teams = TEAMS.map((t, i) =>
      i === 1 ? { ...t, seed: 5 } : i === 4 ? { ...t, seed: 2 } : t,
    );
    const together = Array.from({ length: 200 }, (_, i) => i + 1).find((n) => {
      const d = proposeDraw(
        teams.map((t) => ({ id: t.id, name: t.name, seed: t.seed })),
        ["A", "B", "C", "D"].map((name) => ({ name, capacity: 4 })),
        n,
      );
      const pool = (id: string) => d.placements.find((p) => p.teamId === id)?.poolName;
      return pool(uuid(1)) === pool(uuid(2));
    });
    if (!together) throw new Error("no draw number found");
    stub(
      ageGroup(
        teams.map((t, i) => (i === 0 ? { ...t, poolId: POOLS[0]?.id ?? null, position: 1 } : t)),
      ),
    );
    renderAt(`/tournaments/${T}/age-groups/${A}`);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Or a draw number"), String(together));
    await user.click(screen.getByRole("button", { name: "Show this draw" }));
    const region = screen.getByRole("region", { name: "Proposed draw" });
    expect(within(region).getByRole("status")).toHaveTextContent(
      /Pool [A-D] has 2 Harbourside teams: Team 1, Team 2\./,
    );
    expect(
      within(region).getByText("This replaces the current placements of 1 team."),
    ).toBeInTheDocument();
  });

  it("is not offered once the draw is locked", async () => {
    stub(ageGroup(TEAMS, "2026-12-01T00:00:00.000Z"));
    renderAt(`/tournaments/${T}/age-groups/${A}`);
    await screen.findByRole("heading", { name: "Pools" });
    expect(screen.queryByRole("button", { name: "Propose a draw" })).not.toBeInTheDocument();
  });
});
