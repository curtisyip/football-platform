import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_USER, json, renderAt, sentBody, stubApi } from "@/test-utils";

// Team managers and players (A4, P1 to P4; decision 0018).

const TEAM = "0193f4a2-7c1e-7000-8000-0000000000a1";
const PLAYER_ID = "0193f4a2-7c1e-7000-8000-0000000000b1";
const MANAGER = {
  id: "0193f4a2-7c1e-7000-8000-000000000002",
  email: "pat@example.nz",
  name: "Pat Manager",
  role: "TEAM_MANAGER",
};
const PLAYER = {
  id: PLAYER_ID,
  fullName: "Aroha Smith",
  birthDate: "2016-04-02",
  shirtNumber: 7,
  passportNumber: "NZF123",
  passportExpiry: "2030-01-01",
  passportCheckedAt: null,
};
const squad = (over: Record<string, unknown> = {}) => ({
  team: {
    id: TEAM,
    name: "Lakeside Blue",
    clubName: "Lakeside FC",
    status: "CONFIRMED",
    ageGroup: { id: "0193f4a2-7c1e-7000-8000-0000000000a2", name: "U10", bornOnOrAfter: null },
    tournament: {
      id: "0193f4a2-7c1e-7000-8000-0000000000a3",
      name: "Elite Cup",
      startDate: "2027-01-16",
      endDate: "2027-01-17",
    },
  },
  access: "organiser",
  players: [],
  managers: [],
  warnings: [],
  ...over,
});

afterEach(() => vi.unstubAllGlobals());

describe("squad page (P1 to P4)", () => {
  it("lets a team manager add a player, and shows their teams on the home page", async () => {
    const fetchMock = stubApi({
      "GET /api/auth/me": json(200, MANAGER),
      "GET /api/my/teams": json(200, [
        {
          id: TEAM,
          name: "Lakeside Blue",
          clubName: "Lakeside FC",
          ageGroupName: "U10",
          tournamentName: "Elite Cup",
          playerCount: 0,
        },
      ]),
      [`GET /api/teams/${TEAM}`]: json(200, squad({ access: "manager" })),
      [`POST /api/teams/${TEAM}/players`]: json(
        201,
        squad({
          access: "manager",
          players: [PLAYER],
          warnings: [],
        }),
      ),
    });
    renderAt("/");
    expect(await screen.findByRole("heading", { name: "My teams" })).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("link", { name: /Lakeside Blue/ }));
    expect(await screen.findByRole("heading", { name: "Lakeside Blue" })).toBeInTheDocument();
    // Managers do not manage accounts or check passports.
    expect(screen.queryByRole("region", { name: "Team managers" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add player" }));
    await user.type(screen.getByLabelText("Full name"), "Aroha Smith");
    await user.type(screen.getByLabelText("Shirt number"), "7");
    await user.type(screen.getByLabelText("Date of birth"), "2016-04-02");
    await user.type(screen.getByLabelText("Passport number"), "NZF123");
    await user.type(screen.getByLabelText("Expiry date"), "2030-01-01");
    await user.click(screen.getByRole("button", { name: "Add player" }));

    const list = await screen.findByRole("region", { name: /Players/ });
    expect(await within(list).findByText("Aroha Smith")).toBeInTheDocument();
    expect(within(list).getByText(/Passport NZF123/)).toBeInTheDocument();
    expect(within(list).queryByRole("button", { name: /Mark passport checked/ })).toBeNull();
    expect(sentBody(fetchMock, "POST", `/api/teams/${TEAM}/players`)).toEqual({
      fullName: "Aroha Smith",
      birthDate: "2016-04-02",
      shirtNumber: 7,
      passportNumber: "NZF123",
      passportExpiry: "2030-01-01",
    });
  });

  it("checks a required name and a shirt number range before sending", async () => {
    const fetchMock = stubApi({
      "GET /api/auth/me": json(200, MANAGER),
      [`GET /api/teams/${TEAM}`]: json(200, squad({ access: "manager" })),
    });
    renderAt(`/teams/${TEAM}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Add player" }));
    await user.type(screen.getByLabelText("Shirt number"), "100");
    await user.click(screen.getByRole("button", { name: "Add player" }));
    expect(await screen.findByText("Enter a name.")).toBeInTheDocument();
    expect(screen.getByText("Use 0 to 99.")).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });

  it("shows warnings, and lets the organiser mark a passport checked", async () => {
    const fetchMock = stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/teams/${TEAM}`]: json(
        200,
        squad({
          players: [PLAYER],
          warnings: [
            {
              playerId: PLAYER_ID,
              code: "born-too-early",
              message:
                "Aroha Smith was born on 2016-04-02, before this age group's cut-off of 2017-01-01.",
            },
          ],
        }),
      ),
      [`PUT /api/teams/${TEAM}/players/${PLAYER_ID}/passport-check`]: json(
        200,
        squad({ players: [{ ...PLAYER, passportCheckedAt: "2026-12-23T03:00:00.000Z" }] }),
      ),
    });
    renderAt(`/teams/${TEAM}`);
    expect(await screen.findByText(/before this age group's cut-off/)).toBeInTheDocument();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Mark passport checked for Aroha Smith" }));
    expect(
      await screen.findByRole("button", { name: "Undo passport check for Aroha Smith" }),
    ).toBeInTheDocument();
    expect(
      sentBody(fetchMock, "PUT", `/api/teams/${TEAM}/players/${PLAYER_ID}/passport-check`),
    ).toEqual({
      checked: true,
    });
  });

  it("adds a team manager and shows the one-time password", async () => {
    const manager = {
      id: MANAGER.id,
      name: "Pat Manager",
      email: "pat@example.nz",
      canResetPassword: true,
    };
    const fetchMock = stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/teams/${TEAM}`]: json(200, squad()),
      [`POST /api/teams/${TEAM}/managers`]: json(201, {
        squad: squad({ managers: [manager] }),
        password: "abcde-fghjk-mnpqr-stuvw",
      }),
      [`POST /api/teams/${TEAM}/managers/${MANAGER.id}/password`]: json(200, {
        password: "zzzzz-yyyyy-xxxxx-wwwww",
      }),
    });
    vi.stubGlobal(
      "confirm",
      vi.fn(() => true),
    );
    renderAt(`/teams/${TEAM}`);
    const user = userEvent.setup();
    const region = await screen.findByRole("region", { name: "Team managers" });
    await user.type(within(region).getByLabelText("Manager's name"), "Pat Manager");
    await user.type(within(region).getByLabelText("Manager's email"), "pat@example.nz");
    await user.click(within(region).getByRole("button", { name: "Add team manager" }));
    expect(await within(region).findByText("abcde-fghjk-mnpqr-stuvw")).toBeInTheDocument();
    expect(within(region).getByText(/It will not be shown again/)).toBeInTheDocument();
    expect(sentBody(fetchMock, "POST", `/api/teams/${TEAM}/managers`)).toEqual({
      name: "Pat Manager",
      email: "pat@example.nz",
    });

    await user.click(within(region).getByRole("button", { name: "New password for Pat Manager" }));
    expect(await within(region).findByText("zzzzz-yyyyy-xxxxx-wwwww")).toBeInTheDocument();
  });
});
