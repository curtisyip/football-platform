import { describe, expect, it } from "vitest";
import { DEFAULT_SEEDING_MAP, generateBracketFixtures, parseSource } from "./brackets.js";
import { generatePoolFixtures } from "./fixtures.js";
import { GROUP_ROUND_ROBIN_FINAL, POOLS_4X4_CUP8_PLATE8 } from "./formats.js";
import {
  matchDaySlots,
  describeSlot,
  fixtureCounts,
  generateStageFixtures,
  groupFinalTemplate,
  poolsCupPlateTemplate,
  resolveStructure,
  stageCascade,
  structureProblems,
  type CompetitionStructure,
  type SlotSource,
  type StageResult,
} from "./stages.js";
import { DEFAULT_STANDINGS_RULES } from "./standings.js";

const rules = DEFAULT_STANDINGS_RULES;
const draw = (n: number): SlotSource[] => Array.from({ length: n }, () => ({ kind: "draw" }));
const pos = (group: string, position: number): SlotSource => ({
  kind: "position",
  group,
  position,
});
const won = (match: string): SlotSource => ({ kind: "winner", match });
const lost = (match: string): SlotSource => ({ kind: "loser", match });

/** Results that make the home side win `goals`-0, for the given fixtures and teams. */
function homeWins(
  fixtures: ReturnType<typeof generateStageFixtures>,
  resolution: ReturnType<typeof resolveStructure>,
  codes: (code: string) => boolean,
  results = new Map<string, StageResult>(),
) {
  for (const f of fixtures.filter((x) => codes(x.code))) {
    const r = resolution.fixtures.get(f.code);
    if (!r?.homeTeamId || !r.awayTeamId) throw new Error(`${f.code} is not known yet`);
    results.set(f.code, {
      homeTeamId: r.homeTeamId,
      awayTeamId: r.awayTeamId,
      score: { homeGoals: 1, awayGoals: 0 },
      winner: "home",
    });
  }
  return results;
}

describe("templates match the fixed formats they replace (decision 0012 §5)", () => {
  it("4 pools of 4 then Cup and Plate: same pool fixtures, codes, labels, order and sides", () => {
    const structure = poolsCupPlateTemplate();
    expect(structureProblems(structure)).toEqual([]);
    const fixtures = generateStageFixtures(structure);
    expect(fixtures).toHaveLength(48);

    const team = (pool: string, n: number) => `${pool}${n}`;
    const oldPool = generatePoolFixtures(
      ["A", "B", "C", "D"].map((p) => ({
        poolId: p,
        poolName: p,
        teams: [1, 2, 3, 4].map((n) => ({ teamId: team(p, n), position: n })),
      })),
    );
    const pools = fixtures.filter((f) => f.group !== null);
    expect(
      pools.map((f) => ({
        sequence: f.sequence,
        label: f.label,
        round: f.round,
        group: f.group,
        home: f.home.kind === "place" ? team(f.group ?? "", f.home.place) : null,
        away: f.away.kind === "place" ? team(f.group ?? "", f.away.place) : null,
      })),
    ).toEqual(
      oldPool.map((f) => ({
        sequence: f.sequence,
        label: f.label,
        round: f.round,
        group: f.poolId,
        home: f.homeTeamId,
        away: f.awayTeamId,
      })),
    );

    const oldKnockouts = generateBracketFixtures(POOLS_4X4_CUP8_PLATE8, DEFAULT_SEEDING_MAP, 25);
    const toSlot = (s: (typeof oldKnockouts)[number]["home"]): SlotSource =>
      s.kind === "pool"
        ? pos(s.poolName, s.position)
        : s.kind === "winner"
          ? won(s.code)
          : lost(s.code);
    expect(
      fixtures
        .filter((f) => f.group === null)
        .map((f) => ({
          code: f.code,
          sequence: f.sequence,
          label: f.label,
          home: f.home,
          away: f.away,
        })),
    ).toEqual(
      oldKnockouts.map((f) => ({
        code: f.code,
        sequence: f.sequence,
        label: f.label,
        home: toSlot(f.home),
        away: toSlot(f.away),
      })),
    );
    expect(structure.placings.map((p) => p.position)).toEqual(
      Array.from({ length: 16 }, (_, i) => i + 1),
    );
  });

  it("follows a changed seeding map", () => {
    const seeding = {
      ...DEFAULT_SEEDING_MAP,
      cup: [
        ["A1", "C2"],
        ["B1", "D2"],
        ["C1", "A2"],
        ["D1", "B2"],
      ] as const,
    };
    const qf1 = generateStageFixtures(poolsCupPlateTemplate(seeding)).find(
      (f) => f.code === "CUP-QF1",
    );
    expect(qf1?.away).toEqual(pos("C", 2));
    expect(parseSource("C2")).toEqual({ kind: "pool", poolName: "C", position: 2 });
  });

  it("one group then a final: n(n-1)/2 group fixtures, then 1st v 2nd as CUP-F", () => {
    const structure = groupFinalTemplate(10);
    const fixtures = generateStageFixtures(structure);
    expect(fixtures).toHaveLength(46);
    const final = fixtures.at(-1);
    expect(final).toMatchObject({
      code: "CUP-F",
      label: "Final",
      sequence: 46,
      drawAllowed: false,
    });
    const old = generateBracketFixtures(GROUP_ROUND_ROBIN_FINAL, DEFAULT_SEEDING_MAP, 46)[0];
    expect(old?.code).toBe(final?.code);
    expect(fixtures[0]?.label).toBe("Pool A, round 1");
    expect(structure.placings).toHaveLength(10);
  });
});

/** Cambridge Cup 2026, 8th Grade: 2 groups of 4, then a Cup group and a Plate group of 4
 * (top 2 and bottom 2 of each group), each ending with a final between its top two. */
const cambridge8th: CompetitionStructure = {
  stages: [
    {
      code: "GROUPS",
      name: "Group play",
      groups: [
        { code: "A", name: "Group A", size: 4, rounds: 1, slots: draw(4) },
        { code: "B", name: "Group B", size: 4, rounds: 1, slots: draw(4) },
      ],
      matches: [],
    },
    {
      code: "PA",
      name: "Playoff A",
      groups: [
        {
          code: "CUP",
          name: "Cup group",
          size: 4,
          rounds: 1,
          slots: [pos("A", 1), pos("B", 1), pos("A", 2), pos("B", 2)],
        },
      ],
      matches: [
        {
          code: "CUP-F",
          label: "Cup final",
          home: pos("CUP", 1),
          away: pos("CUP", 2),
          drawAllowed: false,
        },
      ],
    },
    {
      code: "PB",
      name: "Playoff B",
      groups: [
        {
          code: "PLATE",
          name: "Plate group",
          size: 4,
          rounds: 1,
          slots: [pos("A", 3), pos("B", 3), pos("A", 4), pos("B", 4)],
        },
      ],
      matches: [
        {
          code: "PLATE-F",
          label: "Plate final",
          home: pos("PLATE", 1),
          away: pos("PLATE", 2),
          drawAllowed: false,
        },
      ],
    },
  ],
  placings: [
    { position: 1, source: won("CUP-F") },
    { position: 2, source: lost("CUP-F") },
    { position: 3, source: pos("CUP", 3) },
    { position: 4, source: pos("CUP", 4) },
    { position: 5, source: won("PLATE-F") },
    { position: 6, source: lost("PLATE-F") },
    { position: 7, source: pos("PLATE", 3) },
    { position: 8, source: pos("PLATE", 4) },
  ],
};
const cambridgeDraw = {
  A: ["a1", "a2", "a3", "a4"],
  B: ["b1", "b2", "b3", "b4"],
};

describe("a real grade in stages: Cambridge Cup 2026, 8th Grade (decision 0012)", () => {
  const fixtures = generateStageFixtures(cambridge8th);

  it("has 26 fixtures, as Cup Manager shows: 12 group, 12 playoff group, 2 finals", () => {
    expect(structureProblems(cambridge8th)).toEqual([]);
    expect(fixtures).toHaveLength(26);
    expect(fixtureCounts(cambridge8th)).toEqual([
      { stage: "Group play", count: 12 },
      { stage: "Playoff A", count: 7 },
      { stage: "Playoff B", count: 7 },
    ]);
    // Every team plays 3 group games, 3 playoff group games, and possibly a final.
    expect(fixtures.find((f) => f.code === "CUP-F")?.sequence).toBe(19);
  });

  it("leaves later stages unknown until the groups that feed them are complete", () => {
    const none = resolveStructure(cambridge8th, { draw: cambridgeDraw, results: new Map(), rules });
    expect(none.groups.get("A")?.teamIds).toEqual(cambridgeDraw.A);
    expect(none.groups.get("CUP")?.teamIds).toEqual([null, null, null, null]);
    expect(none.groups.get("CUP")?.standings).toBeNull();
    expect(none.fixtures.get("CUP-R1-1")?.homeTeamId).toBeNull();
    expect(none.placings.every((p) => p.teamId === null)).toBe(true);

    // Group A complete, Group B not: the Cup group knows only Group A's places.
    const onlyA = homeWins(fixtures, none, (c) => c.startsWith("A-"));
    const partial = resolveStructure(cambridge8th, { draw: cambridgeDraw, results: onlyA, rules });
    expect(partial.groups.get("CUP")?.teamIds).toEqual(["a1", null, "a2", null]);
  });

  it("fills every stage as results arrive, through to the final placings", () => {
    let results = new Map<string, StageResult>();
    const step = (prefix: (c: string) => boolean) => {
      const r = resolveStructure(cambridge8th, { draw: cambridgeDraw, results, rules });
      results = homeWins(fixtures, r, prefix, results);
    };
    step((c) => c.startsWith("A-") || c.startsWith("B-"));
    step((c) => c.startsWith("CUP-R") || c.startsWith("PLATE-R"));
    step((c) => c === "CUP-F" || c === "PLATE-F");
    const done = resolveStructure(cambridge8th, { draw: cambridgeDraw, results, rules });
    // Home wins every game: the lower draw place wins, so a1 and b1 top their groups.
    expect(done.groups.get("CUP")?.teamIds).toEqual(["a1", "b1", "a2", "b2"]);
    expect(done.groups.get("PLATE")?.teamIds).toEqual(["a3", "b3", "a4", "b4"]);
    expect(done.placings.map((p) => p.teamId)).toEqual([
      "a1",
      "b1",
      "a2",
      "b2",
      "a3",
      "b3",
      "a4",
      "b4",
    ]);
  });

  it("clears later results when a correction changes who went through, stage by stage", () => {
    let results = new Map<string, StageResult>();
    const step = (prefix: (c: string) => boolean) => {
      const r = resolveStructure(cambridge8th, { draw: cambridgeDraw, results, rules });
      results = homeWins(fixtures, r, prefix, results);
    };
    step((c) => c.startsWith("A-") || c.startsWith("B-"));
    step((c) => c.startsWith("CUP-R"));
    step((c) => c === "CUP-F");

    // Correct Group A so that a4 beats everyone: a4 and a1 now go to the Cup group.
    const after = new Map(results);
    for (const [code, r] of results) {
      if (!code.startsWith("A-")) continue;
      if (r.awayTeamId === "a4")
        after.set(code, { ...r, score: { homeGoals: 0, awayGoals: 5 }, winner: "away" });
    }
    const outcome = stageCascade(
      cambridge8th,
      { draw: cambridgeDraw, results, rules, started: new Set() },
      { draw: cambridgeDraw, results: after, rules, started: new Set(["PLATE-R1-1"]) },
    );
    // The Cup group's places 1 and 3 change (a1 moves from 3rd place to 1st, a4 comes in),
    // so every game involving either is cleared, and so is the final. b1 v b2 stands.
    const cleared = new Set(outcome.clearResults);
    expect(cleared.has("CUP-F")).toBe(true);
    const moved = [...results].filter(
      ([c, r]) =>
        c.startsWith("CUP-R") && [r.homeTeamId, r.awayTeamId].some((t) => t === "a1" || t === "a2"),
    );
    expect(moved).toHaveLength(5);
    for (const [c] of moved) expect(cleared.has(c)).toBe(true);
    expect(outcome.clearResults).toHaveLength(6);
    expect(outcome.resolution.groups.get("CUP")?.teamIds).toEqual(["a4", "b1", "a1", "b2"]);
    // A kicked-off Plate game whose teams change has its kick-off undone.
    expect(outcome.undoKickOffs).toEqual(["PLATE-R1-1"]);
  });

  it("describes unknown slots in words", () => {
    expect(describeSlot(pos("CUP", 2), cambridge8th)).toBe("2nd in Cup group");
    expect(describeSlot(won("CUP-F"), cambridge8th)).toBe("Winner Cup final");
  });
});

describe("groups (E1)", () => {
  const league = (size: number, rounds: number): CompetitionStructure => ({
    stages: [
      {
        code: "L",
        name: "League",
        groups: [{ code: "N", name: "North League", size, rounds, slots: draw(size) }],
        matches: [],
      },
    ],
    placings: [],
  });

  it("plays a double round robin with home and away turned round", () => {
    const fixtures = generateStageFixtures(league(4, 2));
    expect(fixtures).toHaveLength(12);
    expect(Math.max(...fixtures.map((f) => f.round))).toBe(6);
    const pair = (f: (typeof fixtures)[number]) =>
      f.home.kind === "place" && f.away.kind === "place" ? `${f.home.place}v${f.away.place}` : "";
    const first = fixtures.filter((f) => f.round <= 3).map(pair);
    const second = fixtures.filter((f) => f.round > 3).map(pair);
    expect(second).toEqual(first.map((p) => p.split("v").reverse().join("v")));
  });

  it("gives an odd group a bye each round: 5 teams play 4 games each", () => {
    const fixtures = generateStageFixtures(league(5, 1));
    expect(fixtures).toHaveLength(10);
    for (let place = 1; place <= 5; place++) {
      expect(
        fixtures.filter(
          (f) =>
            (f.home.kind === "place" && f.home.place === place) ||
            (f.away.kind === "place" && f.away.place === place),
        ),
      ).toHaveLength(4);
    }
  });

  it("does not fill a position while a tie covers it", () => {
    const s: CompetitionStructure = {
      stages: [
        {
          code: "G",
          name: "Groups",
          groups: [{ code: "A", name: "Group A", size: 3, rounds: 1, slots: draw(3) }],
          matches: [],
        },
        {
          code: "F",
          name: "Final",
          groups: [],
          matches: [
            { code: "F", label: "Final", home: pos("A", 1), away: pos("A", 2), drawAllowed: false },
          ],
        },
      ],
      placings: [],
    };
    // Every game a 1-1 draw: all three level after every tiebreaker.
    const fixtures = generateStageFixtures(s);
    const teams = { A: ["x", "y", "z"] };
    const base = resolveStructure(s, { draw: teams, results: new Map(), rules });
    const results = new Map<string, StageResult>();
    for (const f of fixtures.filter((x) => x.group === "A")) {
      const r = base.fixtures.get(f.code);
      results.set(f.code, {
        homeTeamId: r?.homeTeamId ?? "",
        awayTeamId: r?.awayTeamId ?? "",
        score: { homeGoals: 1, awayGoals: 1 },
        winner: null,
      });
    }
    const tied = resolveStructure(s, { draw: teams, results, rules });
    expect(tied.groups.get("A")?.standings?.complete).toBe(true);
    expect(tied.fixtures.get("F")).toMatchObject({ homeTeamId: null, awayTeamId: null });
    const decided = resolveStructure(s, {
      draw: teams,
      results,
      rules,
      decisions: { A: [{ order: ["z", "x", "y"] }] },
    });
    expect(decided.fixtures.get("F")).toMatchObject({ homeTeamId: "z", awayTeamId: "x" });
  });

  it("counts a group result only while it stands for the teams now in the fixture", () => {
    const results = new Map<string, StageResult>([
      [
        "CUP-R1-1",
        {
          homeTeamId: "old",
          awayTeamId: "b2",
          score: { homeGoals: 3, awayGoals: 0 },
          winner: "home",
        },
      ],
    ]);
    const r = resolveStructure(cambridge8th, { draw: cambridgeDraw, results, rules });
    expect(r.fixtures.get("CUP-R1-1")?.resultForOtherTeams).toBe(true);
  });
});

describe("single matches", () => {
  it("a match that may end level has no winner when it does", () => {
    const s: CompetitionStructure = {
      stages: [
        {
          code: "R1",
          name: "Inter-group round",
          groups: [],
          matches: [
            {
              code: "X1",
              label: "Crossover 1",
              home: { kind: "team", teamId: "t1" },
              away: { kind: "team", teamId: "t2" },
              drawAllowed: true,
            },
          ],
        },
      ],
      placings: [],
    };
    expect(structureProblems(s)).toEqual([]);
    const r = resolveStructure(s, {
      draw: {},
      results: new Map([
        [
          "X1",
          {
            homeTeamId: "t1",
            awayTeamId: "t2",
            score: { homeGoals: 2, awayGoals: 2 },
            winner: null,
          },
        ],
      ]),
      rules,
    });
    expect(r.fixtures.get("X1")).toMatchObject({
      homeTeamId: "t1",
      winnerTeamId: null,
      resultForOtherTeams: false,
    });
  });
});

describe("structure problems", () => {
  const stage = (over: Partial<CompetitionStructure["stages"][number]>) => ({
    code: "S",
    name: "Stage",
    groups: [],
    matches: [],
    ...over,
  });

  it("asks for at least one stage, and something in each", () => {
    expect(structureProblems({ stages: [], placings: [] })).toEqual(["Add at least one stage."]);
    expect(structureProblems({ stages: [stage({})], placings: [] })).toEqual([
      "Stage has no groups or matches.",
    ]);
  });

  it("checks sizes, rounds, codes and sources", () => {
    const problems = structureProblems({
      stages: [
        stage({
          groups: [
            { code: "A", name: "Group A", size: 1, rounds: 0, slots: draw(1) },
            { code: "A", name: "Group A again", size: 3, rounds: 1, slots: draw(2) },
          ],
        }),
        stage({
          code: "T",
          name: "Two",
          groups: [
            {
              code: "G",
              name: "Cup group",
              size: 2,
              rounds: 1,
              slots: [pos("A", 1), { kind: "draw" }],
            },
          ],
          matches: [
            { code: "M1", label: "Final", home: won("M2"), away: pos("A", 5), drawAllowed: false },
            { code: "M2", label: "Semi", home: pos("Z", 1), away: pos("A", 1), drawAllowed: false },
          ],
        }),
      ],
      placings: [
        { position: 1, source: won("M1") },
        { position: 1, source: lost("M1") },
      ],
    });
    expect(problems).toEqual([
      "The code A is used twice.",
      "Group A needs at least 2 teams.",
      "Group A plays at least one round robin.",
      "Group A again has 3 places but 2 sources.",
      "Cup group, place 2: only groups of the first stage are filled by the draw.",
      "Final (home): M2 is not played before it.",
      "Final (away): A has only 3 places.",
      "Semi (home): there is no group Z.",
      "Semi (away) and Cup group, place 1 take the same team.",
      "A final position is listed twice.",
    ]);
  });

  it("refuses a group fed by a group of its own stage", () => {
    expect(
      structureProblems({
        stages: [
          stage({
            groups: [
              { code: "A", name: "Group A", size: 2, rounds: 1, slots: draw(2) },
              {
                code: "C",
                name: "Cup group",
                size: 2,
                rounds: 1,
                slots: [pos("A", 1), pos("A", 2)],
              },
            ],
          }),
        ],
        placings: [],
      }),
    ).toEqual([
      "Cup group, place 1: A is not played before it.",
      "Cup group, place 2: A is not played before it.",
    ]);
  });
});

describe("match days (decision 0012 §7)", () => {
  it("dates each round of a stage's groups together, and each section's matches", () => {
    const slots = matchDaySlots(poolsCupPlateTemplate());
    expect(slots.map((s) => [s.key, s.stage, s.label, s.codes.length])).toEqual([
      ["POOLS:R1", "Pools", "Pools, round 1", 8],
      ["POOLS:R2", "Pools", "Pools, round 2", 8],
      ["POOLS:R3", "Pools", "Pools, round 3", 8],
      ["KO:Cup", "Cup and Plate", "Cup", 12],
      ["KO:Plate", "Cup and Plate", "Plate", 12],
    ]);
    expect(slots[0]?.codes.slice(0, 2)).toEqual(["A-R1-1", "A-R1-2"]);
  });

  it("names a stage's only group, and a stage's matches by the stage", () => {
    const slots = matchDaySlots(groupFinalTemplate(4));
    expect(slots.map((s) => [s.label, s.codes])).toEqual([
      ["Pool A, round 1", ["A-R1-1", "A-R1-2"]],
      ["Pool A, round 2", ["A-R2-1", "A-R2-2"]],
      ["Pool A, round 3", ["A-R3-1", "A-R3-2"]],
      ["Final", ["CUP-F"]],
    ]);
  });
});
