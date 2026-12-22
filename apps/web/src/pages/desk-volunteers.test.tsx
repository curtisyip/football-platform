import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_USER, json, renderAt, sentBody, stubApi } from "@/test-utils";

const ID = "0193f4a2-7c1e-7000-8000-0000000000aa";
const DESK = {
  id: "0193f4a2-7c1e-7000-8000-0000000000cc",
  name: "Dana Desk",
  email: "dana@example.nz",
};
const detail = (deskVolunteers: unknown[]) => ({
  id: ID,
  name: "Elite Cup",
  startDate: "2027-01-16",
  endDate: "2027-01-17",
  timeZone: "Pacific/Auckland",
  access: "organiser",
  venues: [],
  ageGroups: [],
  publicInfo: {
    heroImageUrl: null,
    heroVideoUrl: null,
    about: null,
    keyDates: null,
    contactName: null,
    contactEmail: null,
  },
  rules: {
    points: { win: 3, draw: 1, loss: 0 },
    tiebreakers: ["h2h-points"],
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
  deskVolunteers,
});

afterEach(() => vi.unstubAllGlobals());
const region = () => screen.getByRole("region", { name: "Desk volunteers" });

describe("desk volunteers (A2)", () => {
  it("gives a desk account access by email", async () => {
    const fetchMock = stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/tournaments/${ID}`]: json(200, detail([])),
      [`POST /api/tournaments/${ID}/desk-access`]: json(201, detail([DESK])),
    });
    renderAt(`/tournaments/${ID}`);
    expect(await screen.findByText("Only you can enter scores so far.")).toBeInTheDocument();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Desk account email"), "dana@example.nz");
    await user.click(screen.getByRole("button", { name: "Give desk access" }));
    expect(await within(region()).findByText("Dana Desk")).toBeInTheDocument();
    expect(screen.getByLabelText("Desk account email")).toHaveValue("");
    expect(sentBody(fetchMock, "POST", `/api/tournaments/${ID}/desk-access`)).toEqual({
      email: "dana@example.nz",
    });
  });

  it("shows why access could not be given", async () => {
    stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/tournaments/${ID}`]: json(200, detail([])),
      [`POST /api/tournaments/${ID}/desk-access`]: json(409, {
        message: "There is no account for x@example.nz. Desk accounts are created by hand first.",
      }),
    });
    renderAt(`/tournaments/${ID}`);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Desk account email"), "x@example.nz");
    await user.click(screen.getByRole("button", { name: "Give desk access" }));
    expect(
      await within(region()).findByText(/Desk accounts are created by hand first/),
    ).toBeInTheDocument();
  });

  it("removes access after confirming", async () => {
    stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/tournaments/${ID}`]: json(200, detail([DESK])),
      [`DELETE /api/tournaments/${ID}/desk-access/${DESK.id}`]: json(200, detail([])),
    });
    vi.stubGlobal(
      "confirm",
      vi.fn(() => true),
    );
    renderAt(`/tournaments/${ID}`);
    await userEvent
      .setup()
      .click(
        await within(await screen.findByRole("region", { name: "Desk volunteers" })).findByRole(
          "button",
          { name: "Remove" },
        ),
      );
    expect(await screen.findByText("Only you can enter scores so far.")).toBeInTheDocument();
  });

  it("links the organiser to the score desk", async () => {
    stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/tournaments/${ID}`]: json(200, detail([])),
    });
    renderAt(`/tournaments/${ID}`);
    expect(await screen.findByRole("link", { name: "Score desk" })).toHaveAttribute(
      "href",
      `/tournaments/${ID}/desk`,
    );
    expect(screen.getByRole("link", { name: "Public site" })).toHaveAttribute("href", `/t/${ID}`);
  });
});
