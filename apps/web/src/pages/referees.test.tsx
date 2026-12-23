import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_USER, json, renderAt, sentBody, stubApi } from "@/test-utils";

// Referees and their appointments (R1 to R3; decision 0018 §6).

const T = "0193f4a2-7c1e-7000-8000-0000000000c1";
const F1 = "0193f4a2-7c1e-7000-8000-0000000000c2";
const F2 = "0193f4a2-7c1e-7000-8000-0000000000c3";
const RAE = {
  id: "0193f4a2-7c1e-7000-8000-0000000000c4",
  name: "Rae Referee",
  email: "rae@example.nz",
  canResetPassword: true,
  appointments: 0,
};
const placement = (time: string) => ({
  pitchId: "0193f4a2-7c1e-7000-8000-0000000000c5",
  pitchName: "Pitch 1",
  venueName: "Ref Park",
  startsAt: "2027-01-15T20:00:00.000Z",
  date: "2027-01-16",
  time,
});
const match = (
  fixtureId: string,
  label: string,
  time: string | null,
  refereeId: string | null,
) => ({
  fixtureId,
  ageGroupName: "U10",
  label,
  home: { id: null, name: "A1" },
  away: { id: null, name: "A2" },
  status: "awaiting",
  matchDay: null,
  placement: time ? placement(time) : null,
  refereeId,
});
const board = (over: Record<string, unknown> = {}) => ({
  tournament: { id: T, name: "Elite Cup" },
  referees: [],
  matches: [match(F1, "Pool A, round 1", "09:00", null), match(F2, "Cup final", null, null)],
  warnings: [],
  ...over,
});

afterEach(() => vi.unstubAllGlobals());

describe("referees page (R1, R2)", () => {
  it("adds a referee, shows their one-time password, and appoints them to a match", async () => {
    const fetchMock = stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/tournaments/${T}/referees`]: json(200, board()),
      [`POST /api/tournaments/${T}/referees`]: json(201, {
        board: board({ referees: [RAE] }),
        password: "abcde-fghjk-mnpqr-stuvw",
      }),
      [`PUT /api/tournaments/${T}/fixtures/${F1}/referee`]: json(
        200,
        board({
          referees: [{ ...RAE, appointments: 1 }],
          matches: [
            match(F1, "Pool A, round 1", "09:00", RAE.id),
            match(F2, "Cup final", null, null),
          ],
        }),
      ),
    });
    renderAt(`/tournaments/${T}/referees`);
    const user = userEvent.setup();
    expect(
      await screen.findByText("Add a referee above to appoint them to matches."),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText("Referee's name"), "Rae Referee");
    await user.type(screen.getByLabelText("Referee's email"), "rae@example.nz");
    await user.click(screen.getByRole("button", { name: "Add referee" }));
    expect(await screen.findByText("abcde-fghjk-mnpqr-stuvw")).toBeInTheDocument();

    // Grouped by day: the placed match under its date, the other under "Day not set".
    expect(screen.getByRole("heading", { name: "Sat 16 Jan 2027" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Day not set" })).toBeInTheDocument();
    const select = screen.getByLabelText("Referee for U10 Pool A, round 1, A1 v A2");
    await user.selectOptions(select, "Rae Referee");
    expect(await screen.findByText(/1 match$/)).toBeInTheDocument();
    expect(sentBody(fetchMock, "PUT", `/api/tournaments/${T}/fixtures/${F1}/referee`)).toEqual({
      refereeId: RAE.id,
    });
  });

  it("shows clashes as warnings", async () => {
    stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/tournaments/${T}/referees`]: json(
        200,
        board({
          referees: [RAE],
          warnings: [
            {
              refereeId: RAE.id,
              fixtureIds: [F1, F2],
              message:
                "Rae Referee is appointed to U10 Pool A, round 1 at 09:00 and U10 Pool A, round 1 at 09:00, which overlap.",
            },
          ],
        }),
      ),
    });
    renderAt(`/tournaments/${T}/referees`);
    const message = await screen.findByText(/which overlap/);
    expect(message.closest("[role=status]")).toHaveTextContent(/saved anyway/);
  });
});

describe("my matches (R3)", () => {
  it("is a referee's home page, by day, with time, pitch and teams", async () => {
    stubApi({
      "GET /api/auth/me": json(200, { ...TEST_USER, role: "REFEREE", name: "Rae Referee" }),
      "GET /api/my/matches": json(200, [
        {
          ...match(F1, "Pool A, round 1", "09:00", null),
          refereeId: undefined,
          tournament: { id: T, name: "Elite Cup" },
          status: "postponed",
        },
      ]),
    });
    renderAt("/");
    expect(await screen.findByRole("heading", { name: "My matches" })).toBeInTheDocument();
    const day = await screen.findByRole("region", { name: "Sat 16 Jan 2027" });
    expect(within(day).getByText("09:00")).toBeInTheDocument();
    expect(within(day).getByText(/Pitch 1, Ref Park/)).toBeInTheDocument();
    expect(within(day).getByText("A1 v A2")).toBeInTheDocument();
    expect(within(day).getByText("Postponed")).toBeInTheDocument();
    expect(screen.getByText("Referee")).toBeInTheDocument();
  });

  it("says when there is nothing yet", async () => {
    stubApi({
      "GET /api/auth/me": json(200, { ...TEST_USER, role: "REFEREE" }),
      "GET /api/my/matches": json(200, []),
    });
    renderAt("/");
    expect(await screen.findByText(/No appointments yet/)).toBeInTheDocument();
  });
});
