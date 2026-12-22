import { describe, expect, it } from "vitest";
import { oppositeOperation, planBulk, type BulkMatch } from "./bulk.js";

const at = (hhmm: string) => Date.parse(`2027-01-16T${hhmm}:00Z`);
const match = (
  id: string,
  pitchId: string,
  hhmm: string,
  progress: BulkMatch["progress"] = null,
) => ({
  id,
  pitchId,
  start: at(hhmm),
  progress,
});
const day = { from: at("00:00"), to: at("23:59") };

const matches: BulkMatch[] = [
  match("a", "p1", "09:00", "finished"),
  match("b", "p1", "09:30", "in-progress"),
  match("c", "p1", "10:00"),
  match("d", "p2", "10:00"),
  match("e", "p1", "11:00"),
  match("f", "p1", "12:00"),
  { id: "g", pitchId: null, start: null, progress: null },
];

describe("planBulk (I6, I9; decision 0015)", () => {
  it("shifts one pitch's matches in a range, both ends included, skipping those under way or done", () => {
    const plan = planBulk(
      matches,
      { kind: "shift", minutes: 30, pitchId: "p1" },
      {
        from: at("09:00"),
        to: at("11:00"),
      },
    );
    expect(plan.moves).toEqual([
      { id: "c", pitchId: "p1", start: at("10:30") },
      { id: "e", pitchId: "p1", start: at("11:30") },
    ]);
    expect(plan.skipped).toEqual([
      { id: "a", reason: "finished" },
      { id: "b", reason: "in-progress" },
    ]);
  });

  it("shifts every pitch when none is given, earlier as well as later", () => {
    const plan = planBulk(
      matches,
      { kind: "shift", minutes: -15, pitchId: null },
      {
        from: at("10:00"),
        to: at("10:00"),
      },
    );
    expect(plan.moves).toEqual([
      { id: "c", pitchId: "p1", start: at("09:45") },
      { id: "d", pitchId: "p2", start: at("09:45") },
    ]);
  });

  it("moves one pitch's matches to another at the same times", () => {
    const plan = planBulk(matches, { kind: "move-pitch", fromPitchId: "p1", toPitchId: "p3" }, day);
    expect(plan.moves.map((m) => [m.id, m.pitchId, m.start])).toEqual([
      ["c", "p3", at("10:00")],
      ["e", "p3", at("11:00")],
      ["f", "p3", at("12:00")],
    ]);
    expect(plan.skipped.map((s) => s.id)).toEqual(["a", "b"]);
  });

  it("selects nothing outside the range or with no placement", () => {
    expect(
      planBulk(
        matches,
        { kind: "shift", minutes: 10, pitchId: null },
        {
          from: at("13:00"),
          to: at("14:00"),
        },
      ),
    ).toEqual({ moves: [], skipped: [] });
  });

  it("is undone by the opposite operation (I8)", () => {
    const shift = { kind: "shift", minutes: 30, pitchId: "p1" } as const;
    const there = planBulk(matches, shift, day);
    const moved = matches.map((m) => {
      const to = there.moves.find((x) => x.id === m.id);
      return to ? { ...m, ...to } : m;
    });
    const back = planBulk(moved, oppositeOperation(shift), day);
    expect(back.moves.map((m) => [m.id, m.start])).toEqual(
      there.moves.map((m) => [m.id, matches.find((x) => x.id === m.id)?.start ?? 0]),
    );
    expect(oppositeOperation({ kind: "move-pitch", fromPitchId: "p1", toPitchId: "p3" })).toEqual({
      kind: "move-pitch",
      fromPitchId: "p3",
      toPitchId: "p1",
    });
  });
});
