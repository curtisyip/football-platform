import { describe, expect, it } from "vitest";
import {
  DEFAULT_SCHEDULE_RULES,
  fixtureFeeders,
  pitchLabel,
  scheduleConflicts,
  scheduleRulesProblems,
  type ScheduledMatch,
} from "./schedule.js";
import { groupFinalTemplate, poolsCupPlateTemplate } from "./stages.js";

const MIN = 60_000;
const at = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return ((h ?? 0) * 60 + (m ?? 0)) * MIN;
};
const fmt = (ms: number) => {
  const mins = Math.round(ms / MIN);
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
};
const team = (id: string) => ({ id, name: `Team ${id}` });
const match = (
  id: string,
  start: string | null,
  pitch: string | null,
  teams: string[],
  feeders: string[] = [],
): ScheduledMatch => ({
  id,
  label: `M${id}`,
  pitchId: pitch,
  pitchName: pitch ? `Pitch ${pitch}` : null,
  start: start === null ? null : at(start),
  teams: teams.map(team),
  feeders,
});
const rules = { matchMinutes: 30, minRestMinutes: 30 };

describe("scheduleConflicts (F2; decision 0014)", () => {
  it("finds nothing in a clean schedule", () => {
    expect(
      scheduleConflicts(
        [
          match("1", "09:00", "1", ["a", "b"]),
          match("2", "09:00", "2", ["c", "d"]),
          match("3", "10:00", "1", ["a", "c"]),
          match("4", null, null, ["a", "b"]),
        ],
        rules,
        fmt,
      ),
    ).toEqual([]);
  });

  it("warns when a pitch is double-booked", () => {
    const c = scheduleConflicts(
      [match("1", "09:00", "1", ["a", "b"]), match("2", "09:20", "1", ["c", "d"])],
      rules,
      fmt,
    );
    expect(c).toEqual([
      {
        kind: "pitch-clash",
        fixtureIds: ["1", "2"],
        message: "Pitch 1 is double-booked at 09:20: M1 and M2.",
      },
    ]);
  });

  it("does not count back-to-back matches on a pitch as a clash", () => {
    expect(
      scheduleConflicts(
        [match("1", "09:00", "1", ["a", "b"]), match("2", "09:30", "1", ["c", "d"])],
        rules,
        fmt,
      ),
    ).toEqual([]);
  });

  it("warns when a team plays two matches at once", () => {
    const c = scheduleConflicts(
      [match("1", "09:00", "1", ["a", "b"]), match("2", "09:00", "2", ["a", "c"])],
      rules,
      fmt,
    );
    expect(c.map((x) => x.message)).toEqual([
      "Team a play two matches at once: M1 at 09:00 and M2 at 09:00.",
    ]);
  });

  it("warns when the rest gap is below the minimum, and not at it", () => {
    const short = scheduleConflicts(
      [match("1", "09:00", "1", ["a", "b"]), match("2", "09:40", "2", ["b", "c"])],
      rules,
      fmt,
    );
    expect(short).toEqual([
      {
        kind: "rest-gap",
        fixtureIds: ["1", "2"],
        message: "Team b have 10 minutes' rest between M1 and M2; the minimum is 30.",
      },
    ]);
    expect(
      scheduleConflicts(
        [match("1", "09:00", "1", ["a", "b"]), match("2", "10:00", "2", ["b", "c"])],
        rules,
        fmt,
      ),
    ).toEqual([]);
    expect(
      scheduleConflicts(
        [match("1", "09:00", "1", ["a", "b"]), match("2", "09:30", "2", ["b", "c"])],
        { matchMinutes: 30, minRestMinutes: 0 },
        fmt,
      ),
    ).toEqual([]);
  });

  it("warns when a match starts before a match it waits for ends", () => {
    const c = scheduleConflicts(
      [
        match("1", "09:00", "1", ["a", "b"]),
        match("2", "09:05", "2", ["c", "d"]),
        match("F", "09:20", "3", [], ["1", "2"]),
        match("G", "09:30", "3", [], ["1", "X"]),
      ],
      rules,
      fmt,
    );
    expect(c.filter((x) => x.kind === "before-feeder")).toEqual([
      {
        kind: "before-feeder",
        fixtureIds: ["1", "2", "F"],
        message: "MF at 09:20 starts before 2 matches it waits for end: M2 ends at 09:35.",
      },
    ]);
  });

  it("reports several conflicts in kick-off order", () => {
    const c = scheduleConflicts(
      [
        match("3", "11:00", "1", ["e", "f"]),
        match("4", "11:10", "1", ["g", "h"]),
        match("1", "09:00", "1", ["a", "b"]),
        match("2", "09:10", "2", ["a", "c"]),
      ],
      rules,
      fmt,
    );
    expect(c.map((x) => x.kind)).toEqual(["team-clash", "pitch-clash"]);
  });
});

describe("fixtureFeeders", () => {
  it("makes the Cup quarter-finals wait for their pools and the semi-finals for the quarters", () => {
    const feeders = fixtureFeeders(poolsCupPlateTemplate());
    expect(feeders.get("A-R1-1")).toEqual([]);
    const qf1 = feeders.get("CUP-QF1") ?? [];
    expect(qf1.filter((c) => c.startsWith("A-")).length).toBe(6);
    expect(qf1.filter((c) => c.startsWith("B-")).length).toBe(6);
    expect(feeders.get("CUP-SF1")).toEqual(["CUP-QF1", "CUP-QF2"]);
  });

  it("makes a final wait for its whole group", () => {
    const feeders = fixtureFeeders(groupFinalTemplate(4));
    const final = [...feeders.entries()].find(([code]) => !code.startsWith("A-"));
    expect(final?.[1]).toHaveLength(6);
  });
});

describe("pitchLabel", () => {
  it("names bare numbers as pitches, and adds the venue when there are several", () => {
    expect(pitchLabel("Park", "3", false)).toBe("Pitch 3");
    expect(pitchLabel("Park", "Main", false)).toBe("Main");
    expect(pitchLabel("Park", "3", true)).toBe("Park · Pitch 3");
  });
});

describe("scheduleRulesProblems", () => {
  it("accepts the defaults and refuses odd values", () => {
    expect(scheduleRulesProblems(DEFAULT_SCHEDULE_RULES)).toEqual([]);
    expect(scheduleRulesProblems({ matchMinutes: 2, minRestMinutes: -1 })).toEqual([
      "A match must last a whole number of minutes from 5 to 180.",
      "The rest gap must be a whole number of minutes from 0 to 600.",
    ]);
  });
});
