import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { formatFor, InputError, readInput } from "./input.js";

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
        "U9,Pool,A1 FC,A4 FC,1,1,extra time,,,",
        "U9,Cup,A1 FC,Nobody FC,1,0,golden goal,,,",
        "U10,Plate,A1 FC,B1 FC,,,,,,",
        "U9,Cup,A1 FC,A1 FC,,,,,,maybe",
        "U9,Plate,B1 FC,C1 FC,2,2,,5,4,",
      ].join("\n"),
    );
    expect(problems()).toEqual([
      "matches.csv line 2: give both home_goals and away_goals.",
      'matches.csv line 3: stage "Group" is not pool, cup, plate or final.',
      "matches.csv line 4: pool matches have no extra time.",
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

  it("loads an age group with every team in Pool A as one group, then a final (decision 0011)", () => {
    const group = (n: number) =>
      Array.from({ length: n }, (_, i) => `Elite D,A,Club ${i + 1},Team ${i + 1},`);
    writeFileSync(join(dir, "teams.csv"), teamsCsv(group(10)));
    writeFileSync(
      join(dir, "matches.csv"),
      ["age_group,stage,home,away,home_goals,away_goals", "Elite D,Final,Team 1,Team 2,1,0"].join(
        "\n",
      ),
    );
    const input = readInput(dir);
    expect(formatFor(input.teams, "Elite D")).toBe("GROUP_ROUND_ROBIN_FINAL");
    expect(formatFor(input.teams, "U9")).toBe("POOLS_4X4_CUP8_PLATE8");
    expect(input.matches[0]).toMatchObject({ stage: "CUP", home: "Team 1", away: "Team 2" });
  });

  it("holds one group to 3 to 16 teams", () => {
    writeFileSync(
      join(dir, "teams.csv"),
      ["age_group,pool,club,team", "Tiny,A,Club 1,Team 1", "Tiny,A,Club 2,Team 2"].join("\n"),
    );
    expect(problems()).toEqual(["Tiny has 2 teams in one group; it needs 3 to 16."]);
  });

  describe("structures.json (decision 0012)", () => {
    const draw = (n: number) => Array.from({ length: n }, () => ({ kind: "draw" }));
    const pos = (group: string, position: number) => ({ kind: "position", group, position });
    const structure = {
      stages: [
        {
          code: "GROUPS",
          name: "Group play",
          groups: [
            { code: "A", name: "Group A", size: 3, rounds: 1, slots: draw(3) },
            { code: "B", name: "Group B", size: 3, rounds: 1, slots: draw(3) },
          ],
          matches: [],
        },
        {
          code: "FINALS",
          name: "Finals",
          groups: [],
          matches: [
            { code: "F", label: "Final", home: pos("A", 1), away: pos("B", 1), drawAllowed: false },
          ],
        },
      ],
      placings: [{ position: 1, source: { kind: "winner", match: "F" } }],
    };
    const teams = (pools: string[]) =>
      ["age_group,pool,club,team", ...pools.map((p, i) => `U12,${p},Club ${i},T${i}`)].join("\n");

    it("reads groups by name or code, and rows by group, match or stage", () => {
      writeFileSync(join(dir, "structures.json"), JSON.stringify({ u12: structure }));
      writeFileSync(join(dir, "teams.csv"), teams(["Group A", "a", "A", "B", "group b", "b"]));
      writeFileSync(
        join(dir, "matches.csv"),
        [
          "age_group,stage,home,away,home_goals,away_goals",
          "U12,Group A,T0,T1,1,0",
          "U12,Final,T0,T3,2,1",
          "U12,finals,T0,T3,2,1",
        ].join("\n"),
      );
      writeFileSync(
        join(dir, "reference.csv"),
        ["age_group,table,position,team", "U12,group b,1,T3", "U12,Final,1,T0"].join("\n"),
      );
      const input = readInput(dir);
      expect(input.teams.map((t) => t.pool)).toEqual(["A", "A", "A", "B", "B", "B"]);
      expect(input.matches.map((m) => [m.stage, m.target])).toEqual([
        ["POOL", { kind: "group", code: "A", name: "Group A" }],
        ["CUP", { kind: "fixtures", codes: ["F"], name: "Final" }],
        ["CUP", { kind: "fixtures", codes: ["F"], name: "Finals" }],
      ]);
      expect(input.reference.map((r) => [r.table, r.pool])).toEqual([
        ["Group B", "B"],
        ["Final", null],
      ]);
      expect(input.structures.get("u12")?.stages).toHaveLength(2);
      expect(formatFor(input.teams, "U12")).toBe("POOLS_4X4_CUP8_PLATE8");
    });

    it("checks the structure, its group sizes and the names that use it", () => {
      const fedFirst = {
        ...structure,
        stages: [
          {
            ...structure.stages[0],
            groups: [{ code: "A", name: "Group A", size: 3, rounds: 1, slots: [pos("B", 1)] }],
          },
        ],
        placings: [],
      };
      writeFileSync(
        join(dir, "structures.json"),
        JSON.stringify({ U12: structure, U13: fedFirst, U14: structure }),
      );
      writeFileSync(join(dir, "teams.csv"), teams(["A", "A", "B", "Cup"]));
      writeFileSync(
        join(dir, "matches.csv"),
        ["age_group,stage,home,away", "U12,Plate,T0,T1"].join("\n"),
      );
      expect(problems()).toEqual(
        expect.arrayContaining([
          'teams.csv line 5: pool "Cup" is not a first-stage group (Group A, Group B).',
          'matches.csv line 2: stage "Plate" is not a group, match or stage of U12\'s structure.',
          "U12 Group A has 2 teams; its structure needs 3.",
          "U12 Group B has 1 teams; its structure needs 3.",
          "structures.json, U13: Group A is in the first stage, so the draw fills every place in it.",
          "structures.json: U14 is not an age group in teams.csv.",
        ]),
      );
    });
  });
});
