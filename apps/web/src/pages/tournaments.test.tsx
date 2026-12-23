import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_USER, json, renderAt, sentBody, stubApi } from "@/test-utils";

const ID = "0193f4a2-7c1e-7000-8000-0000000000aa";
const VENUE_ID = "0193f4a2-7c1e-7000-8000-0000000000bb";
const DETAIL = {
  id: ID,
  name: "Elite Cup",
  startDate: "2027-01-16",
  endDate: "2027-01-17",
  timeZone: "Pacific/Auckland",
  access: "organiser",
  deskVolunteers: [] as unknown[],
  publicInfo: {
    heroImageUrl: null,
    heroVideoUrl: null,
    about: null,
    keyDates: null,
    contactName: null,
    contactEmail: null,
  },
  venues: [] as unknown[],
  ageGroups: [] as unknown[],
  rules: {
    points: { win: 3, draw: 1, loss: 0 },
    tiebreakers: [
      "h2h-points",
      "h2h-goal-difference",
      "h2h-goals-for",
      "goal-difference",
      "goals-for",
    ],
    reapplyHeadToHead: true,
    shootOuts: { enabled: false, win: 3, loss: 0, winnerGoal: true },
    forfeitGoals: 3,
    schedule: { matchMinutes: 30, minRestMinutes: 30 },
    seeding: {
      cup: [
        ["A1", "B2"],
        ["C1", "D2"],
        ["B1", "A2"],
        ["D1", "C2"],
      ],
      plate: [
        ["A3", "B4"],
        ["C3", "D4"],
        ["B3", "A4"],
        ["D3", "C4"],
      ],
    },
  },
};
const me = json(200, TEST_USER);

afterEach(() => vi.unstubAllGlobals());

describe("tournaments (B1)", () => {
  it("lists tournaments with their dates", async () => {
    stubApi({ "GET /api/auth/me": me, "GET /api/tournaments": json(200, [DETAIL]) });
    renderAt("/");
    const link = await screen.findByRole("link", { name: /Elite Cup/ });
    expect(link).toHaveAttribute("href", `/tournaments/${ID}`);
    expect(link).toHaveTextContent("Sat 16 Jan 2027 – Sun 17 Jan 2027");
  });

  it("hides New tournament from desk volunteers", async () => {
    stubApi({
      "GET /api/auth/me": json(200, { ...TEST_USER, role: "DESK" }),
      "GET /api/tournaments": json(200, []),
    });
    renderAt("/");
    expect(await screen.findByText("No tournaments to show yet.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "New tournament" })).not.toBeInTheDocument();
  });

  it("creates a tournament and opens it", async () => {
    const fetchMock = stubApi({
      "GET /api/auth/me": me,
      "POST /api/tournaments": json(201, DETAIL),
      "GET /api/tournaments": json(200, [DETAIL]),
    });
    const router = renderAt("/tournaments/new");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Tournament name"), "Elite Cup");
    await user.type(screen.getByLabelText("First day"), "2027-01-16");
    await user.type(screen.getByLabelText("Last day"), "2027-01-17");
    expect(screen.getByLabelText("Time zone")).toHaveValue("Pacific/Auckland");
    await user.click(screen.getByRole("button", { name: "Create tournament" }));

    expect(await screen.findByRole("heading", { name: "Elite Cup" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/tournaments/${ID}`);
    expect(sentBody(fetchMock, "POST", "/api/tournaments")).toEqual({
      name: "Elite Cup",
      startDate: "2027-01-16",
      endDate: "2027-01-17",
      timeZone: "Pacific/Auckland",
    });
  });

  it("checks the dates before sending", async () => {
    const fetchMock = stubApi({ "GET /api/auth/me": me });
    renderAt("/tournaments/new");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Tournament name"), "Elite Cup");
    await user.type(screen.getByLabelText("First day"), "2027-01-17");
    await user.type(screen.getByLabelText("Last day"), "2027-01-16");
    await user.click(screen.getByRole("button", { name: "Create tournament" }));
    expect(
      await screen.findByText("The end date cannot be before the start date."),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("shows not found for a tournament the user cannot see", async () => {
    stubApi({
      "GET /api/auth/me": me,
      [`GET /api/tournaments/${ID}`]: json(404, { message: "Tournament not found." }),
    });
    renderAt(`/tournaments/${ID}`);
    expect(
      await screen.findByRole("heading", { name: "Tournament not found" }),
    ).toBeInTheDocument();
  });

  it("adds a venue and a pitch", async () => {
    const withVenue = {
      ...DETAIL,
      venues: [{ id: VENUE_ID, name: "Bill McKinlay Park", address: null, pitches: [] }],
    };
    const withPitch = {
      ...DETAIL,
      venues: [
        {
          ...withVenue.venues[0],
          pitches: [{ id: "0193f4a2-7c1e-7000-8000-0000000000cc", name: "Pitch 1" }],
        },
      ],
    };
    const fetchMock = stubApi({
      "GET /api/auth/me": me,
      [`GET /api/tournaments/${ID}`]: json(200, DETAIL),
      [`POST /api/tournaments/${ID}/venues`]: json(201, withVenue),
      [`POST /api/tournaments/${ID}/venues/${VENUE_ID}/pitches`]: json(201, withPitch),
    });
    renderAt(`/tournaments/${ID}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Add venue" }));
    await user.type(screen.getByLabelText("Venue name"), "Bill McKinlay Park");
    await user.click(screen.getByRole("button", { name: "Add venue" }));

    const venue = await screen.findByRole("heading", { name: "Bill McKinlay Park" });
    const card = venue.closest("div.rounded-lg") as HTMLElement;
    await user.type(within(card).getByLabelText("New pitch at Bill McKinlay Park"), "Pitch 1");
    await user.click(within(card).getByRole("button", { name: "Add pitch" }));
    expect(await screen.findByRole("button", { name: "Rename Pitch 1" })).toBeInTheDocument();

    // Once done, the pitches fold into a compact row of names.
    await user.click(within(card).getByRole("button", { name: "Done" }));
    expect(
      within(screen.getByRole("list", { name: "Pitches at Bill McKinlay Park" })).getByText(
        "Pitch 1",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Rename Pitch 1" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit pitches at Bill McKinlay Park" }));
    expect(screen.getByRole("button", { name: "Rename Pitch 1" })).toBeInTheDocument();

    expect(sentBody(fetchMock, "POST", `/api/tournaments/${ID}/venues`)).toEqual({
      name: "Bill McKinlay Park",
      address: null,
    });
    expect(
      sentBody(fetchMock, "POST", `/api/tournaments/${ID}/venues/${VENUE_ID}/pitches`),
    ).toEqual({
      name: "Pitch 1",
    });
  });

  it("shows the API's message when a save is refused", async () => {
    stubApi({
      "GET /api/auth/me": me,
      [`GET /api/tournaments/${ID}`]: json(200, DETAIL),
      [`POST /api/tournaments/${ID}/venues`]: json(409, {
        message: 'A venue named "Park" already exists.',
      }),
    });
    renderAt(`/tournaments/${ID}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Add venue" }));
    await user.type(screen.getByLabelText("Venue name"), "Park");
    await user.click(screen.getByRole("button", { name: "Add venue" }));
    expect(await screen.findByText('A venue named "Park" already exists.')).toBeInTheDocument();
  });
});

describe("age groups (B2, B4)", () => {
  const AGE_GROUP = {
    id: "0193f4a2-7c1e-7000-8000-0000000000dd",
    name: "U10",
    teamCap: 16,
    format: "POOLS_4X4_CUP8_PLATE8",
    standingsPublic: true,
    bornOnOrAfter: null,
    teamCount: 0,
    drawLocked: false,
    pools: ["A", "B", "C", "D"].map((name, i) => ({
      id: `0193f4a2-7c1e-7000-8000-00000000010${i}`,
      name,
    })),
  };

  it("adds an age group with the defaults and shows its pools", async () => {
    const fetchMock = stubApi({
      "GET /api/auth/me": me,
      [`GET /api/tournaments/${ID}`]: json(200, DETAIL),
      [`POST /api/tournaments/${ID}/age-groups`]: json(201, { ...DETAIL, ageGroups: [AGE_GROUP] }),
    });
    renderAt(`/tournaments/${ID}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Add age group" }));
    await user.type(screen.getByLabelText("Name, e.g. U10"), "U10");
    expect(screen.getByLabelText("Team cap")).toHaveValue(16);
    expect(screen.getByLabelText("Show standings on the public site")).toBeChecked();
    expect(screen.getByLabelText(/^16 teams: 4 pools of 4/)).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Add age group" }));

    expect(await screen.findByRole("link", { name: "U10" })).toHaveAttribute(
      "href",
      `/tournaments/${ID}/age-groups/${AGE_GROUP.id}`,
    );
    expect(
      screen.getByText(/0 of 16 teams · Pools A, B, C, D · Standings shown publicly/),
    ).toBeInTheDocument();
    expect(sentBody(fetchMock, "POST", `/api/tournaments/${ID}/age-groups`)).toEqual({
      name: "U10",
      teamCap: 16,
      standingsPublic: true,
      bornOnOrAfter: null,
      format: "POOLS_4X4_CUP8_PLATE8",
    });
  });

  it("adds an age group in one group, then a final (decision 0011)", async () => {
    const fetchMock = stubApi({
      "GET /api/auth/me": me,
      [`GET /api/tournaments/${ID}`]: json(200, DETAIL),
      [`POST /api/tournaments/${ID}/age-groups`]: json(201, {
        ...DETAIL,
        ageGroups: [
          {
            ...AGE_GROUP,
            name: "Elite Group D",
            teamCap: 10,
            format: "GROUP_ROUND_ROBIN_FINAL",
            pools: [{ id: AGE_GROUP.pools[0]?.id, name: "A" }],
          },
        ],
      }),
    });
    renderAt(`/tournaments/${ID}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Add age group" }));
    await user.type(screen.getByLabelText("Name, e.g. U10"), "Elite Group D");
    await user.clear(screen.getByLabelText("Team cap"));
    await user.type(screen.getByLabelText("Team cap"), "10");
    await user.click(screen.getByLabelText(/^One group of 3 to 16/));
    await user.click(screen.getByRole("button", { name: "Add age group" }));

    expect(await screen.findByText(/0 of 10 teams · Pools A ·/)).toBeInTheDocument();
    expect(screen.getByText(/^One group of 3 to 16/)).toBeInTheDocument();
    expect(sentBody(fetchMock, "POST", `/api/tournaments/${ID}/age-groups`)).toEqual({
      name: "Elite Group D",
      teamCap: 10,
      standingsPublic: true,
      bornOnOrAfter: null,
      format: "GROUP_ROUND_ROBIN_FINAL",
    });
  });

  it("only offers Delete for an age group with no teams", async () => {
    stubApi({
      "GET /api/auth/me": me,
      [`GET /api/tournaments/${ID}`]: json(200, {
        ...DETAIL,
        ageGroups: [
          AGE_GROUP,
          { ...AGE_GROUP, id: "0193f4a2-7c1e-7000-8000-0000000000ee", name: "U11", teamCount: 3 },
        ],
      }),
    });
    renderAt(`/tournaments/${ID}`);
    expect(await screen.findByRole("button", { name: "Delete U10" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete U11" })).not.toBeInTheDocument();
  });
});
