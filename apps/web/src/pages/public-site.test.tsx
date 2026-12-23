import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_USER, json, renderAt, sentBody, stubApi } from "@/test-utils";

const ID = "0193f4a2-7c1e-7000-8000-0000000000aa";
const NONE = {
  heroImageUrl: null,
  heroVideoUrl: null,
  about: null,
  keyDates: null,
  contactName: null,
  contactEmail: null,
  showScorers: false,
};
const detail = (publicInfo: object = NONE) => ({
  id: ID,
  name: "Elite Cup",
  startDate: "2027-01-16",
  endDate: "2027-01-17",
  timeZone: "Pacific/Auckland",
  access: "organiser",
  deskVolunteers: [],
  publicInfo,
  venues: [],
  ageGroups: [],
  rules: {
    points: { win: 3, draw: 1, loss: 0 },
    tiebreakers: ["goal-difference"],
    reapplyHeadToHead: true,
    shootOuts: { enabled: false, win: 3, loss: 0, winnerGoal: false },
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
});

afterEach(() => vi.unstubAllGlobals());

const region = () => screen.getByRole("region", { name: "Public site" });

describe("public site details (decision 0017)", () => {
  it("saves colours, a hero photo, About, key dates and a contact; blanks are sent as null", async () => {
    const saved = {
      theme: "navy",
      heroImageUrl: "https://example.nz/hero.jpg",
      heroVideoUrl: null,
      about: "Two days of football.",
      keyDates: "Sat 16 Jan: Pools",
      contactName: "Sam",
      contactEmail: "cup@example.nz",
      showScorers: true,
    };
    const fetchMock = stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/tournaments/${ID}`]: json(200, detail()),
      [`PUT /api/tournaments/${ID}/public-info`]: json(200, detail(saved)),
    });
    renderAt(`/tournaments/${ID}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Edit public site" }));
    await user.click(screen.getByLabelText("Navy and red"));
    await user.type(screen.getByLabelText("Hero photo link"), saved.heroImageUrl);
    await user.type(screen.getByLabelText("About"), saved.about);
    await user.type(screen.getByLabelText("Key dates (one per line)"), saved.keyDates);
    await user.type(screen.getByLabelText("Contact name"), saved.contactName);
    await user.type(screen.getByLabelText("Contact email"), saved.contactEmail);
    // J13: off by default; the organiser turns it on knowingly.
    const scorers = screen.getByRole("checkbox", { name: /Show goal scorers/ });
    expect(scorers).not.toBeChecked();
    await user.click(scorers);
    await user.click(screen.getByRole("button", { name: "Save public site" }));

    expect(await within(region()).findByText(saved.heroImageUrl)).toBeInTheDocument();
    expect(within(region()).getByText("Colours: Navy and red")).toBeInTheDocument();
    expect(within(region()).getByText("Goal scorers: shown publicly by name")).toBeInTheDocument();
    expect(sentBody(fetchMock, "PUT", `/api/tournaments/${ID}/public-info`)).toEqual(saved);
  });

  it("refuses a photo link that is not https", async () => {
    stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      [`GET /api/tournaments/${ID}`]: json(200, detail()),
    });
    renderAt(`/tournaments/${ID}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Edit public site" }));
    await user.type(screen.getByLabelText("Hero photo link"), "http://example.nz/a.jpg");
    await user.click(screen.getByRole("button", { name: "Save public site" }));
    expect(await screen.findByText("Paste a link that starts with https://.")).toBeInTheDocument();
  });
});
