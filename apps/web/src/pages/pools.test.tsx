import { poolsCupPlateTemplate } from "@football/engine";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_USER, json, renderAt, sentBody, stubApi } from "@/test-utils";

const T = "0193f4a2-7c1e-7000-8000-0000000000aa";
const A = "0193f4a2-7c1e-7000-8000-0000000000dd";
const BASE = `/api/tournaments/${T}/age-groups/${A}`;
const uuid = (n: number) => `0193f4a2-7c1e-7000-8000-${String(n).padStart(12, "0")}`;
const POOLS = ["A", "B", "C", "D"].map((name, i) => ({ id: uuid(100 + i), name }));
const pool = (name: string) => POOLS.find((p) => p.name === name)?.id ?? null;

const team = (
  n: number,
  name: string,
  clubId: number,
  poolName: string | null,
  position: number | null,
) => ({
  id: uuid(n),
  name,
  club: { id: uuid(clubId), name: `Club ${clubId}` },
  status: "CONFIRMED",
  seed: null,
  contactName: null,
  contactEmail: null,
  contactPhone: null,
  poolId: poolName ? pool(poolName) : null,
  position,
});

const ageGroup = (teams: unknown[]) => ({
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
  fixtures: [] as unknown[],
  pools: POOLS,
  teams,
});

afterEach(() => vi.unstubAllGlobals());

function stub(teams: unknown[], extra: Record<string, () => Response> = {}) {
  return stubApi({
    "GET /api/auth/me": json(200, TEST_USER),
    [`GET ${BASE}`]: json(200, ageGroup(teams)),
    "GET /api/clubs": json(200, []),
    [`GET /api/tournaments/${T}`]: json(200, {}),
    ...extra,
  });
}

const poolCard = (name: string) =>
  screen.getByRole("heading", { name: new RegExp(`^Pool ${name} `) }).parentElement as HTMLElement;

describe("pool placement (D3, D6)", () => {
  it("shows each pool's teams in draw order and the teams not yet placed", async () => {
    stub([
      team(1, "Second", 501, "A", 2),
      team(2, "First", 502, "A", 1),
      team(3, "Waiting", 503, null, null),
    ]);
    renderAt(`/tournaments/${T}/age-groups/${A}`);
    await screen.findByRole("heading", { name: "Pools" });
    const a = poolCard("A");
    expect(within(a).getByRole("heading")).toHaveTextContent("Pool A (2 of 4)");
    expect(
      within(a)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual([expect.stringMatching(/^First/), expect.stringMatching(/^Second/)]);
    expect(within(poolCard("B")).getByText("Empty")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Not in a pool (1)" })).toBeInTheDocument();
    expect(screen.getByLabelText("Pool for Waiting")).toHaveValue("");
  });

  it("places a team by choosing its pool", async () => {
    const waiting = team(3, "Waiting", 503, null, null);
    const fetchMock = stub([waiting], {
      [`PUT ${BASE}/teams/${waiting.id}/placement`]: json(200, {
        ageGroup: ageGroup([{ ...waiting, poolId: pool("C"), position: 1 }]),
        warnings: [],
      }),
    });
    renderAt(`/tournaments/${T}/age-groups/${A}`);
    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText("Pool for Waiting"), "Pool C");
    expect(await within(poolCard("C")).findByText("Waiting")).toBeInTheDocument();
    expect(sentBody(fetchMock, "PUT", `${BASE}/teams/${waiting.id}/placement`)).toEqual({
      poolId: pool("C"),
    });
  });

  it("marks full pools as unavailable in the picker", async () => {
    stub([
      ...[1, 2, 3, 4].map((n) => team(n, `Full ${n}`, 500 + n, "B", n)),
      team(9, "Waiting", 509, null, null),
    ]);
    renderAt(`/tournaments/${T}/age-groups/${A}`);
    const picker = await screen.findByLabelText("Pool for Waiting");
    const optionB = within(picker).getByRole("option", { name: "Pool B (full)" });
    expect(optionB).toBeDisabled();
    expect(within(picker).getByRole("option", { name: "Pool A" })).toBeEnabled();
  });

  it("always shows same-club pools as a warning, without blocking", async () => {
    stub([
      team(1, "Red", 501, "D", 1),
      team(2, "Blue", 501, "D", 2),
      team(3, "Elsewhere", 501, "A", 1),
    ]);
    renderAt(`/tournaments/${T}/age-groups/${A}`);
    expect(await screen.findByText("Pool D has 2 Club 501 teams: Blue, Red.")).toBeInTheDocument();
    expect(screen.getByLabelText("Pool for Red")).toBeEnabled();
  });
});
