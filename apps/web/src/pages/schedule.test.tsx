import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_USER, json, renderAt, sentBody, stubApi } from "@/test-utils";

const T = "0193f4a2-7c1e-7000-8000-0000000000aa";
const A = "0193f4a2-7c1e-7000-8000-0000000000dd";
const uuid = (n: number) => `0193f4a2-7c1e-7000-8000-${String(n).padStart(12, "0")}`;
const P1 = uuid(201);
const P2 = uuid(202);

const fixture = (
  n: number,
  home: [number, string],
  away: [number, string],
  placement: { pitchId: string; time: string } | null = null,
) => ({
  id: uuid(n),
  ageGroupId: A,
  ageGroupName: "U10",
  stage: "POOL",
  poolName: "A",
  label: `Pool A, round ${n}`,
  sequence: n,
  home: { id: uuid(home[0]), name: home[1] },
  away: { id: uuid(away[0]), name: away[1] },
  winner: null,
  status: "awaiting",
  startedAt: null,
  matchDay: placement ? "2027-01-16" : null,
  placement: placement
    ? {
        pitchId: placement.pitchId,
        pitchName: placement.pitchId === P1 ? "Pitch 1" : "Pitch 2",
        venueName: "Waitākere Park",
        startsAt: `2027-01-15T${placement.time === "09:00" ? "20:00" : "21:00"}:00.000Z`,
        date: "2027-01-16",
        time: placement.time,
      }
    : null,
  lastChange: null,
  notices: [],
  resultVersion: 0,
  result: null,
  flags: [],
  feederIds: [],
});

const view = (fixtures: unknown[], unplaced: number) => ({
  tournament: {
    id: T,
    name: "Elite Cup",
    timeZone: "Pacific/Auckland",
    startDate: "2027-01-16",
    endDate: "2027-01-17",
    matchMinutes: 30,
    minRestMinutes: 30,
  },
  pitches: [
    { id: P1, name: "Pitch 1", venueName: "Waitākere Park" },
    { id: P2, name: "Pitch 2", venueName: "Waitākere Park" },
  ],
  ageGroups: [{ id: A, name: "U10", total: fixtures.length, unplaced }],
  fixtures,
  conflicts: [],
});

const PLACED = fixture(1, [1, "Harbourside"], [2, "Lakeside"], { pitchId: P1, time: "09:00" });
const WAITING = fixture(2, [3, "Kauri Park"], [4, "Northcote"]);
const CLASH = fixture(3, [1, "Harbourside"], [3, "Kauri Park"]);

afterEach(() => vi.unstubAllGlobals());

function stub(extra: Record<string, () => Response> = {}) {
  return stubApi({
    "GET /api/auth/me": json(200, TEST_USER),
    [`GET /api/tournaments/${T}/schedule`]: json(200, view([PLACED, WAITING, CLASH], 2)),
    [`GET /api/tournaments/${T}/notices`]: json(200, []),
    ...extra,
  });
}

describe("the schedule (F1 to F4; decision 0014)", () => {
  it("lists what is left to place per age group and the placed matches by day", async () => {
    stub();
    renderAt(`/tournaments/${T}/schedule`);
    expect(await screen.findByText("U10: 2 of 3 to place")).toBeInTheDocument();
    const placed = screen.getByRole("region", { name: /Placed/ });
    expect(within(placed).getByRole("heading", { name: "Sat 16 Jan" })).toBeInTheDocument();
    expect(
      within(placed).getByRole("listitem", { name: "U10 Pool A, round 1: Harbourside v Lakeside" }),
    ).toHaveTextContent("09:00 · Pitch 1");
  });

  it("places a match with the slot picker, after the pitch's last match by default", async () => {
    const fetchMock = stub({
      [`PUT /api/tournaments/${T}/fixtures/${WAITING.id}/placement`]: json(200, {
        schedule: view([PLACED, { ...WAITING, placement: PLACED.placement }, CLASH], 1),
        warnings: [],
      }),
    });
    renderAt(`/tournaments/${T}/schedule`);
    const user = userEvent.setup();
    const row = await screen.findByRole("listitem", {
      name: "U10 Pool A, round 2: Kauri Park v Northcote",
    });
    await user.click(within(row).getByRole("button", { name: "Place" }));
    expect(within(row).getByLabelText("Pitch")).toHaveValue(P1);
    expect(within(row).getByLabelText("Date")).toHaveValue("2027-01-16");
    expect(within(row).getByLabelText("Kick-off")).toHaveValue("09:30");
    await user.selectOptions(within(row).getByLabelText("Pitch"), P2);
    expect(within(row).getByLabelText("Kick-off")).toHaveValue("09:00");
    await user.click(within(row).getByRole("button", { name: "Place" }));
    expect(
      sentBody(fetchMock, "PUT", `/api/tournaments/${T}/fixtures/${WAITING.id}/placement`),
    ).toEqual({ placement: { pitchId: P2, date: "2027-01-16", time: "09:00" } });
  });

  it("shows conflicts while picking, and lets the organiser place anyway (F3)", async () => {
    const fetchMock = stub({
      [`PUT /api/tournaments/${T}/fixtures/${CLASH.id}/placement`]: json(200, {
        schedule: {
          ...view([PLACED, WAITING, CLASH], 2),
          conflicts: [
            {
              kind: "team-clash",
              fixtureIds: [PLACED.id, CLASH.id],
              message: "Harbourside play two matches at once.",
            },
          ],
        },
        warnings: [{ code: "team-clash", message: "Harbourside play two matches at once." }],
      }),
    });
    renderAt(`/tournaments/${T}/schedule`);
    const user = userEvent.setup();
    const row = await screen.findByRole("listitem", {
      name: "U10 Pool A, round 3: Harbourside v Kauri Park",
    });
    await user.click(within(row).getByRole("button", { name: "Place" }));
    await user.selectOptions(within(row).getByLabelText("Pitch"), P2);
    const time = within(row).getByLabelText("Kick-off");
    await user.clear(time);
    await user.type(time, "09:10");
    expect(within(row).getByRole("status")).toHaveTextContent(
      "Harbourside play two matches at once: U10 Pool A, round 1 at Sat 16 Jan 09:00 and U10 Pool A, round 3 at Sat 16 Jan 09:10.",
    );
    await user.click(within(row).getByRole("button", { name: "Place anyway" }));
    expect(
      sentBody(fetchMock, "PUT", `/api/tournaments/${T}/fixtures/${CLASH.id}/placement`),
    ).toEqual({ placement: { pitchId: P2, date: "2027-01-16", time: "09:10" } });
    expect(await screen.findByText("Harbourside play two matches at once.")).toBeInTheDocument();
  });

  it("takes a placed match off the schedule", async () => {
    const fetchMock = stub({
      [`PUT /api/tournaments/${T}/fixtures/${PLACED.id}/placement`]: json(200, {
        schedule: view([{ ...PLACED, placement: null }, WAITING, CLASH], 3),
        warnings: [],
      }),
    });
    renderAt(`/tournaments/${T}/schedule`);
    const user = userEvent.setup();
    const row = await screen.findByRole("listitem", {
      name: "U10 Pool A, round 1: Harbourside v Lakeside",
    });
    await user.click(within(row).getByRole("button", { name: "Move" }));
    await user.click(within(row).getByRole("button", { name: "Take off the schedule" }));
    expect(
      sentBody(fetchMock, "PUT", `/api/tournaments/${T}/fixtures/${PLACED.id}/placement`),
    ).toEqual({ placement: null });
    expect(await screen.findByText("U10: 3 of 3 to place")).toBeInTheDocument();
  });

  it("postpones a match, lists a cancelled one apart, and reinstates it (I1; decision 0015)", async () => {
    const fetchMock = stub({
      [`POST /api/tournaments/${T}/fixtures/${PLACED.id}/postpone`]: json(200, {
        schedule: view(
          [
            { ...PLACED, placement: null, status: "postponed" },
            WAITING,
            { ...CLASH, status: "cancelled" },
          ],
          2,
        ),
        warnings: [],
      }),
      [`POST /api/tournaments/${T}/fixtures/${CLASH.id}/reinstate`]: json(200, {
        schedule: view([PLACED, WAITING, CLASH], 2),
        warnings: [],
      }),
    });
    renderAt(`/tournaments/${T}/schedule`);
    const user = userEvent.setup();
    const row = await screen.findByRole("listitem", {
      name: "U10 Pool A, round 1: Harbourside v Lakeside",
    });
    await user.click(within(row).getByRole("button", { name: "Move" }));
    await user.click(within(row).getByRole("button", { name: "Postpone" }));
    await user.click(within(row).getByRole("button", { name: "Postpone the match" }));
    expect(fetchMock.mock.calls.some(([p]) => String(p).endsWith(`${PLACED.id}/postpone`))).toBe(
      true,
    );
    const toPlace = screen.getByRole("region", { name: /To place/ });
    expect(
      within(toPlace).getByRole("listitem", { name: /Harbourside v Lakeside/ }),
    ).toHaveTextContent("Postponed");
    const cancelled = screen.getByRole("region", { name: /Cancelled/ });
    await user.click(within(cancelled).getByRole("button", { name: "Reinstate" }));
    await user.click(within(cancelled).getByRole("button", { name: "Reinstate the match" }));
    expect(await screen.findByText("U10: 2 of 3 to place")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /Cancelled/ })).not.toBeInTheDocument();
  });

  it("drafts a notice when a placed match moves, and sends it when ticked (I2)", async () => {
    const fetchMock = stub({
      [`PUT /api/tournaments/${T}/fixtures/${PLACED.id}/placement`]: json(200, {
        schedule: view([PLACED, WAITING, CLASH], 2),
        warnings: [],
      }),
    });
    renderAt(`/tournaments/${T}/schedule`);
    const user = userEvent.setup();
    const row = await screen.findByRole("listitem", {
      name: "U10 Pool A, round 1: Harbourside v Lakeside",
    });
    await user.click(within(row).getByRole("button", { name: "Move" }));
    const time = within(row).getByLabelText("Kick-off");
    await user.clear(time);
    await user.type(time, "11:00");
    // Not a tournament day today, so the notice starts unticked.
    const tick = within(row).getByLabelText("Publish a notice on the public site");
    expect(tick).not.toBeChecked();
    await user.click(tick);
    expect(within(row).getByLabelText("Notice")).toHaveValue(
      "U10 Pool A, round 1 (Harbourside v Lakeside) has moved from Sat 16 Jan 09:00 on Pitch 1 to Sat 16 Jan 11:00 on Pitch 1.",
    );
    await user.click(within(row).getByRole("button", { name: "Move here" }));
    expect(
      sentBody(fetchMock, "PUT", `/api/tournaments/${T}/fixtures/${PLACED.id}/placement`),
    ).toEqual({
      placement: { pitchId: P1, date: "2027-01-16", time: "11:00" },
      notice:
        "U10 Pool A, round 1 (Harbourside v Lakeside) has moved from Sat 16 Jan 09:00 on Pitch 1 to Sat 16 Jan 11:00 on Pitch 1.",
    });
  });

  it("publishes a tournament-wide notice and clears one (I3)", async () => {
    const notice = {
      id: uuid(900),
      text: "Pitch 2 is closed after rain.",
      fixture: null,
      createdAt: "2027-01-15T20:40:00.000Z",
      createdLocal: { date: "2027-01-16", time: "09:40" },
      cleared: false,
    };
    const fetchMock = stub({
      [`POST /api/tournaments/${T}/notices`]: json(201, [notice]),
      [`POST /api/tournaments/${T}/notices/${notice.id}/clear`]: json(200, [
        { ...notice, cleared: true },
      ]),
    });
    renderAt(`/tournaments/${T}/schedule`);
    const user = userEvent.setup();
    await user.type(
      await screen.findByLabelText("Notice for the whole tournament"),
      "Pitch 2 is closed after rain.",
    );
    await user.click(screen.getByRole("button", { name: "Publish notice" }));
    expect(sentBody(fetchMock, "POST", `/api/tournaments/${T}/notices`)).toEqual({
      text: "Pitch 2 is closed after rain.",
    });
    const section = screen.getByRole("region", { name: /Notices/ });
    expect(await within(section).findByText("Pitch 2 is closed after rain.")).toBeInTheDocument();
    expect(within(section).getByText(/Sat 16 Jan 09:40 · Whole tournament/)).toBeInTheDocument();
    await user.click(within(section).getByRole("button", { name: "Clear" }));
    expect(
      await within(section).findByText("1 cleared notice kept in the record."),
    ).toBeInTheDocument();
  });

  it("previews a bulk shift, then applies it with one notice (I6 to I8)", async () => {
    const fetchMock = stub({
      [`POST /api/tournaments/${T}/schedule/bulk/preview`]: json(200, {
        moves: [
          {
            fixtureId: PLACED.id,
            label: "U10 Pool A, round 1",
            teams: "Harbourside v Lakeside",
            before: { date: "2027-01-16", time: "09:00", pitchName: "1" },
            after: { date: "2027-01-16", time: "09:30", pitchName: "1" },
          },
        ],
        skipped: [{ fixtureId: uuid(77), label: "U10 Pool B, round 1", reason: "in-progress" }],
        conflicts: [],
        notice: "The match on Pitch 1 on Sat 16 Jan kicks off 30 minutes later.",
        token: "tok",
      }),
      [`POST /api/tournaments/${T}/schedule/bulk`]: json(200, {
        schedule: view([PLACED, WAITING, CLASH], 2),
        warnings: [],
      }),
    });
    renderAt(`/tournaments/${T}/schedule`);
    const user = userEvent.setup();
    const section = await screen.findByRole("region", { name: "Shift or move matches" });
    await user.click(within(section).getByRole("button", { name: "Open" }));
    await user.selectOptions(within(section).getByLabelText("On"), P1);
    await user.click(within(section).getByRole("button", { name: "Preview" }));
    expect(sentBody(fetchMock, "POST", `/api/tournaments/${T}/schedule/bulk/preview`)).toEqual({
      date: "2027-01-16",
      from: "00:00",
      to: "23:59",
      operation: { kind: "shift", minutes: 30, pitchId: P1 },
    });
    const panel = await within(section).findByRole("region", { name: "Preview" });
    expect(panel).toHaveTextContent("1 match change:");
    expect(panel).toHaveTextContent("Harbourside v Lakeside: 09:00 Pitch 1 → 09:30 Pitch 1");
    expect(panel).toHaveTextContent("U10 Pool B, round 1 (under way)");
    await user.click(within(panel).getByLabelText("Publish a notice on the public site"));
    await user.click(within(panel).getByRole("button", { name: "Apply" }));
    expect(sentBody(fetchMock, "POST", `/api/tournaments/${T}/schedule/bulk`)).toEqual({
      change: {
        date: "2027-01-16",
        from: "00:00",
        to: "23:59",
        operation: { kind: "shift", minutes: 30, pitchId: P1 },
      },
      token: "tok",
      notice: "The match on Pitch 1 on Sat 16 Jan kicks off 30 minutes later.",
    });
    expect(
      await within(section).findByText("1 match changed. To undo, apply the opposite change."),
    ).toBeInTheDocument();
  });
});
