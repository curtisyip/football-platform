import { poolsCupPlateTemplate } from "@football/engine";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_USER, json, renderAt, sentBody, stubApi } from "@/test-utils";

const T = "0193f4a2-7c1e-7000-8000-0000000000aa";
const A = "0193f4a2-7c1e-7000-8000-0000000000dd";
const BASE = `/api/tournaments/${T}/age-groups/${A}`;
const uuid = (n: number) => `0193f4a2-7c1e-7000-8000-${String(n).padStart(12, "0")}`;

const AGE_GROUP = {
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
  pools: ["A", "B", "C", "D"].map((name, i) => ({ id: uuid(100 + i), name })),
  teams: [] as unknown[],
};

const team = (n: number, name: string, club: string, extra: object = {}) => ({
  id: uuid(n),
  name,
  club: { id: uuid(n + 500), name: club },
  status: "CONFIRMED",
  seed: null,
  contactName: null,
  contactEmail: null,
  contactPhone: null,
  poolId: null,
  position: null,
  ...extra,
});

const CLUBS = [{ id: uuid(900), name: "Ponsonby AFC", teamCount: 1, logoUrl: null }];

afterEach(() => vi.unstubAllGlobals());

const teamsSection = () => screen.getByRole("region", { name: /^Teams/ });

function stub(extra: Record<string, () => Response> = {}, ageGroup: object = AGE_GROUP) {
  return stubApi({
    "GET /api/auth/me": json(200, TEST_USER),
    [`GET ${BASE}`]: json(200, ageGroup),
    "GET /api/clubs": json(200, CLUBS),
    ...extra,
  });
}

describe("teams (C2, C3, C5)", () => {
  it("adds a team with a contact, and shows warnings from the save", async () => {
    const added = team(1, "Ponsonby 2", "Ponsonby F.C.");
    const fetchMock = stub({
      [`POST ${BASE}/teams`]: json(201, {
        ageGroup: { ...AGE_GROUP, teams: [added] },
        warnings: [
          {
            code: "similar-club",
            message: 'New club "Ponsonby F.C." looks like existing club "Ponsonby AFC".',
          },
        ],
      }),
      [`GET /api/tournaments/${T}`]: json(200, {}),
    });
    renderAt(`/tournaments/${T}/age-groups/${A}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Add team" }));
    await user.type(screen.getByLabelText("Team name"), "Ponsonby 2");
    await user.type(screen.getByLabelText("Club"), "Ponsonby F.C.");

    // Warned while typing, with a one-tap fix offered; not blocked.
    expect(await screen.findByText(/Looks like existing club/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Use Ponsonby AFC" })).toBeInTheDocument();

    await user.type(screen.getByLabelText("Seed (optional)"), "3");
    await user.type(screen.getByLabelText("Name"), "Alex Coach");
    await user.type(screen.getByLabelText("Email"), "alex@example.nz");
    await user.click(screen.getByRole("button", { name: "Add team" }));

    expect(await screen.findByText("Saved, with a warning:")).toBeInTheDocument();
    expect(within(teamsSection()).getByText("Ponsonby 2")).toBeInTheDocument();
    expect(sentBody(fetchMock, "POST", `${BASE}/teams`)).toEqual({
      name: "Ponsonby 2",
      clubName: "Ponsonby F.C.",
      seed: 3,
      contactName: "Alex Coach",
      contactEmail: "alex@example.nz",
      contactPhone: null,
    });
  });

  it("uses the existing club when the similar-club suggestion is taken", async () => {
    stub();
    renderAt(`/tournaments/${T}/age-groups/${A}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Add team" }));
    await user.type(screen.getByLabelText("Club"), "Ponsonby");
    await user.click(await screen.findByRole("button", { name: "Use Ponsonby AFC" }));
    expect(screen.getByLabelText("Club")).toHaveValue("Ponsonby AFC");
    expect(screen.queryByText(/Looks like existing club/)).not.toBeInTheDocument();
  });

  it("lists confirmed teams first, then withdrawn ones, and offers reinstate", async () => {
    stub(
      {},
      {
        ...AGE_GROUP,
        teams: [
          team(1, "Alpha", "Club A", { status: "WITHDRAWN" }),
          team(2, "Beta", "Club B", { seed: 1 }),
        ],
      },
    );
    renderAt(`/tournaments/${T}/age-groups/${A}`);
    expect(await screen.findByRole("heading", { name: "Teams (1 of 16)" })).toBeInTheDocument();
    const rows = within(teamsSection())
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(rows[0]).toMatch(/^BetaSeed 1/);
    expect(rows[1]).toMatch(/^AlphaWithdrawn/);
    expect(screen.getByRole("button", { name: "Withdraw Beta" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reinstate Alpha" })).toBeInTheDocument();
  });

  it("withdraws a team after confirming", async () => {
    const beta = team(2, "Beta", "Club B");
    const fetchMock = stub(
      {
        [`POST ${BASE}/teams/${beta.id}/withdraw`]: json(200, {
          ageGroup: { ...AGE_GROUP, teams: [{ ...beta, status: "WITHDRAWN" }] },
          warnings: [],
        }),
        [`GET /api/tournaments/${T}`]: json(200, {}),
      },
      { ...AGE_GROUP, teams: [beta] },
    );
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderAt(`/tournaments/${T}/age-groups/${A}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Withdraw Beta" }));
    expect(await screen.findByRole("button", { name: "Reinstate Beta" })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/teams/${beta.id}/withdraw`, expect.anything());
  });

  it("hides Add team when the age group is full", async () => {
    stub({}, { ...AGE_GROUP, teamCap: 1, teams: [team(1, "Only", "Club")] });
    renderAt(`/tournaments/${T}/age-groups/${A}`);
    expect(await screen.findByRole("heading", { name: "Teams (1 of 1)" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add team" })).not.toBeInTheDocument();
  });
});
