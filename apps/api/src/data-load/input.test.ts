import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { InputError, readInput } from "./input.js";

// Row-level checks on the data load's input (C1, C7), before anything is written.

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "load-input-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function teamsCsv(extra: string[] = []): string {
  const rows = ["age_group,pool,club,team,seed"];
  for (const pool of ["A", "B", "C", "D"]) {
    for (let n = 1; n <= 4; n++) rows.push(`U9,${pool},Club ${pool}${n},${pool}${n} FC,`);
  }
  return [...rows, ...extra].join("\n");
}

function problems(): string[] {
  try {
    readInput(dir);
  } catch (error) {
    if (error instanceof InputError) return error.problems;
    throw error;
  }
  return [];
}

describe("readInput", () => {
  it("accepts a valid folder, with matches, reference and rules optional", () => {
    writeFileSync(join(dir, "teams.csv"), teamsCsv());
    const input = readInput(dir);
    expect(input.teams).toHaveLength(16);
    expect(input.teams[0]).toMatchObject({ ageGroup: "U9", pool: "A", team: "A1 FC", seed: null });
    expect(input.matches).toEqual([]);
    expect(input.rules).toBeNull();
  });

  it("needs teams.csv", () => {
    expect(problems()).toEqual([`teams.csv is missing from ${dir}.`]);
  });

  it("names the file and line of each bad row", () => {
    writeFileSync(join(dir, "teams.csv"), teamsCsv(["U9,E,Club X,X FC,0", "U9,A,,A1 fc,"]));
    expect(problems()).toEqual([
      'teams.csv line 18: pool "E" is not A to D.',
      'teams.csv line 18: seed "0" is not a whole number from 1.',
      "teams.csv line 19: club is empty.",
    ]);
  });

  it("holds the format to 16 teams in 4 pools of 4, with no repeated names", () => {
    writeFileSync(join(dir, "teams.csv"), teamsCsv(["U9,A,Club Y,a1  fc,"]));
    expect(problems()).toEqual([
      "teams.csv line 18: a1  fc is already on line 2.",
      "U9 has 17 teams; the format needs 16.",
      "U9 Pool A has 5 teams; it needs 4.",
    ]);
  });

  it("checks match rows: stage, scores, deciders, and teams that exist", () => {
    writeFileSync(join(dir, "teams.csv"), teamsCsv());
    writeFileSync(
      join(dir, "matches.csv"),
      [
        "age_group,stage,home,away,home_goals,away_goals,decided_by,home_penalties,away_penalties,forfeit",
        "U9,Pool,A1 FC,A2 FC,2,,,,,",
        "U9,Group,A1 FC,A3 FC,1,0,,,,",
        "U9,Pool,A1 FC,A4 FC,1,1,penalties,,,",
        "U9,Cup,A1 FC,Nobody FC,1,0,golden goal,,,",
        "U10,Plate,A1 FC,B1 FC,,,,,,",
        "U9,Cup,A1 FC,A1 FC,,,,,,maybe",
        "U9,Plate,B1 FC,C1 FC,2,2,,5,4,",
      ].join("\n"),
    );
    expect(problems()).toEqual([
      "matches.csv line 2: give both home_goals and away_goals.",
      'matches.csv line 3: stage "Group" is not pool, cup or plate.',
      "matches.csv line 4: pool matches have no extra time or penalties.",
      'matches.csv line 5: decided_by "golden goal" is not normal, extra time or penalties.',
      'matches.csv line 7: forfeit "maybe" is not home or away.',
      "matches.csv line 6: age group U10 is not in teams.csv.",
      "matches.csv line 6: age group U10 is not in teams.csv.",
    ]);
  });

  it("reads a shoot-out score as a match decided on penalties", () => {
    writeFileSync(join(dir, "teams.csv"), teamsCsv());
    writeFileSync(
      join(dir, "matches.csv"),
      "age_group,stage,home,away,home_goals,away_goals,home_penalties,away_penalties\nU9,Plate,B1 FC,C1 FC,2,2,5,4",
    );
    expect(readInput(dir).matches[0]?.result).toEqual({
      kind: "score",
      homeGoals: 2,
      awayGoals: 2,
      decidedBy: "PENALTIES",
      homePenalties: 5,
      awayPenalties: 4,
    });
  });
});
