import { groupFinalTemplate } from "@football/engine";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_USER, json, renderAt, sentBody, stubApi } from "@/test-utils";

// The stage builder (B2; decision 0012 §6), on a one-group age group.

const T = "0193f4a2-7c1e-7000-8000-0000000000aa";
const A = "0193f4a2-7c1e-7000-8000-0000000000dd";
const BASE = `/api/tournaments/${T}/age-groups/${A}`;
const PAGE = `/tournaments/${T}/age-groups/${A}`;
const POOL = { id: "0193f4a2-7c1e-7000-8000-000000000100", name: "A" };

const ageGroup = (over: Record<string, unknown> = {}) => ({
  id: A,
  name: "8th Grade",
  teamCap: 16,
  format: "GROUP_ROUND_ROBIN_FINAL",
  standingsPublic: true,
  tournament: { id: T, name: "Cambridge Cup" },
  drawLockedAt: null,
  structure: groupFinalTemplate(4),
  customStructure: false,
  matchDays: [],
  fixtures: [],
  pools: [POOL],
  teams: [],
  ...over,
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

const section = async () => {
  await screen.findByRole("heading", { name: "How it's played" });
  return within(screen.getByRole("region", { name: "How it's played" }));
};

describe("the stage builder (B2; decision 0012 §6)", () => {
  it("shows the format's stages, matches and placings", async () => {
    stub(ageGroup());
    renderAt(PAGE);
    const s = await section();
    expect(s.getByText(/From the format/)).toBeInTheDocument();
    expect(s.getByRole("heading", { name: "Group (6 matches)" })).toBeInTheDocument();
    expect(s.getByText("Pool A: 4 teams, 3 games each")).toBeInTheDocument();
    expect(s.getByText("Final: 1st in Pool A v 2nd in Pool A")).toBeInTheDocument();
    expect(s.getByText("3rd: 3rd in Pool A")).toBeInTheDocument();
  });

  it("edits a stage and saves the structure", async () => {
    const saved = ageGroup({ customStructure: true });
    const fetchMock = stub(ageGroup(), {
      [`PUT ${BASE}/structure`]: json(200, { ageGroup: saved, warnings: [] }),
    });
    renderAt(PAGE);
    const user = userEvent.setup();
    const s = await section();
    await user.click(s.getByRole("button", { name: "Customise stages" }));
    const name = s.getAllByLabelText("Match name")[0]!;
    await user.clear(name);
    await user.type(name, "Grand final");
    await user.type(s.getByLabelText("Shown under, for Grand final"), "Cup");
    expect(s.getByRole("status")).toHaveTextContent("7 matches in all");
    await user.click(s.getByRole("button", { name: "Save stages" }));
    expect(await s.findByText("Set for this age group.")).toBeInTheDocument();
    const body = sentBody(fetchMock, "PUT", `${BASE}/structure`) as {
      stages: { matches: { label: string; section?: string }[] }[];
    };
    expect(body.stages[1]?.matches[0]).toMatchObject({ label: "Grand final", section: "Cup" });
  });

  it("lists what is missing and does not save until it is chosen", async () => {
    stub(ageGroup());
    renderAt(PAGE);
    const user = userEvent.setup();
    const s = await section();
    await user.click(s.getByRole("button", { name: "Customise stages" }));
    await user.click(s.getAllByRole("button", { name: "Add match" })[1]!);
    expect(s.getByRole("alert")).toHaveTextContent("Every match needs a name.");
    await user.type(s.getAllByLabelText("Match name")[1]!, "3rd place");
    expect(s.getByRole("alert")).toHaveTextContent("Choose both sides of 3rd place.");
    expect(s.getByRole("button", { name: "Save stages" })).toBeDisabled();
    await user.selectOptions(s.getByLabelText("Home side of 3rd place"), "3rd in Pool A");
    await user.selectOptions(s.getByLabelText("Away side of 3rd place"), "4th in Pool A");
    expect(s.queryByRole("alert")).toBeNull();
    expect(s.getByRole("status")).toHaveTextContent("8 matches in all");
    expect(s.getByRole("button", { name: "Save stages" })).toBeEnabled();
  });

  it("goes back to the format", async () => {
    const fetchMock = stub(ageGroup({ customStructure: true }), {
      [`DELETE ${BASE}/structure`]: json(200, { ageGroup: ageGroup(), warnings: [] }),
    });
    renderAt(PAGE);
    const user = userEvent.setup();
    const s = await section();
    await user.click(s.getByRole("button", { name: "Use the format" }));
    expect(await s.findByText(/From the format/)).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(true);
  });

  it("cannot change once the draw is locked", async () => {
    stub(ageGroup({ drawLockedAt: "2027-04-10T08:00:00.000Z" }));
    renderAt(PAGE);
    const s = await section();
    expect(s.getByText(/cannot change/)).toBeInTheDocument();
    expect(s.queryByRole("button", { name: "Customise stages" })).toBeNull();
  });
});
