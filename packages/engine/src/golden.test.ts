import { describe, expect, it } from "vitest";
import bracketFile from "./golden/u11-provisional-bracket.json" with { type: "json" };
import elite2026AB from "./golden/elite-2026-group-a-b.json" with { type: "json" };
import elite2026C from "./golden/elite-2026-group-c.json" with { type: "json" };
import elite2026D from "./golden/elite-2026-group-d.json" with { type: "json" };
import otherRules from "./golden/u11-provisional-other-rules.json" with { type: "json" };
import u11 from "./golden/u11-provisional.json" with { type: "json" };
import {
  DEFAULT_SEEDING_MAP,
  finalPlacings,
  generateBracketFixtures,
  knockoutWinner,
  resolveBracket,
  type BracketFixtureState,
  type KnockoutScore,
} from "./brackets.js";
import { generatePoolFixtures } from "./fixtures.js";
import { POOLS_4X4_CUP8_PLATE8 } from "./formats.js";
import {
  generateStageFixtures,
  groupFinalTemplate,
  poolsCupPlateTemplate,
  resolveStructure,
  type CompetitionStructure,
  type StageResult,
} from "./stages.js";
import {
  computeStandings,
  DEFAULT_STANDINGS_RULES,
  type PoolFixtureResult,
  type StandingsRules,
} from "./standings.js";

/**
 * Golden-file tests (H3, N7): replay a whole age group's pool results and compare the
 * tables line by line with the expected ones in ./golden. The u11-provisional files are
 * invented; the elite-2026 files are the real 2026 Elite Cup results and tables
 * (decision 0011; golden/README.md).
 */
interface GoldenPool {
  teams: string[];
  results: string[];
  decisions?: string[][];
  expected: string[];
}
interface GoldenFile {
  description: string;
  provisional: boolean;
  /**
   * "cup-manager": the expected lines are Cup Manager's published table, which names no
   * tiebreaker, so the comparison leaves ours out.
   */
  reference?: "cup-manager";
  rules: "default" | StandingsRules;
  pools: Record<string, GoldenPool>;
}

const FILES: Record<string, GoldenFile> = {
  "u11-provisional.json": u11 as GoldenFile,
  "u11-provisional-other-rules.json": otherRules as GoldenFile,
  // Real results from the 2026 Elite Cup (decision 0011): one group per category.
  "elite-2026-group-a-b.json": elite2026AB as GoldenFile,
  "elite-2026-group-c.json": elite2026C as GoldenFile,
  "elite-2026-group-d.json": elite2026D as GoldenFile,
};

const RESULT_LINE = /^(.+?) (\d+)-(\d+) (.+)$/;

/** Turns result lines into the pool's generated fixtures with results attached. */
function replay(poolName: string, pool: GoldenPool): PoolFixtureResult[] {
  const generated = generatePoolFixtures([
    {
      poolId: poolName,
      poolName,
      teams: pool.teams.map((teamId, i) => ({ teamId, position: i + 1 })),
    },
  ]);
  const results = pool.results.map((line) => {
    const m = RESULT_LINE.exec(line);
    if (!m) throw new Error(`Pool ${poolName}: cannot read "${line}"`);
    const [, home = "", homeGoals = "", awayGoals = "", away = ""] = m;
    // Like the data load (C7): a row matches a generated fixture by team pair, either way round.
    const fixture = generated.find(
      (f) =>
        (f.homeTeamId === home && f.awayTeamId === away) ||
        (f.homeTeamId === away && f.awayTeamId === home),
    );
    if (!fixture) throw new Error(`Pool ${poolName}: "${line}" matches no fixture`);
    const flipped = fixture.homeTeamId !== home;
    return {
      fixture,
      result: {
        homeGoals: Number(flipped ? awayGoals : homeGoals),
        awayGoals: Number(flipped ? homeGoals : awayGoals),
      },
    };
  });
  if (new Set(results.map((r) => r.fixture.sequence)).size !== results.length) {
    throw new Error(`Pool ${poolName}: a match appears twice`);
  }
  return generated.map((f) => ({
    homeTeamId: f.homeTeamId,
    awayTeamId: f.awayTeamId,
    result: results.find((r) => r.fixture === f)?.result ?? null,
  }));
}

describe.each(Object.entries(FILES))("golden standings %s", (_name, file) => {
  const rules = file.rules === "default" ? DEFAULT_STANDINGS_RULES : file.rules;

  it.each(Object.entries(file.pools))("pool %s", (poolName, pool) => {
    const standings = computeStandings({
      teamIds: pool.teams,
      fixtures: replay(poolName, pool),
      rules,
      decisions: (pool.decisions ?? []).map((order) => ({ order })),
    });
    const lines = standings.rows.map((r) => {
      const line = `${r.position}${r.tied ? "=" : ""} ${r.teamId} | ${r.played} ${r.won} ${r.drawn} ${r.lost} | ${r.goalsFor}-${r.goalsAgainst} | ${r.points}`;
      return file.reference === "cup-manager" ? line : `${line} | ${r.separatedBy ?? "tied"}`;
    });
    expect(lines).toEqual(pool.expected);
    expect(standings.complete).toBe(
      pool.results.length === (pool.teams.length * (pool.teams.length - 1)) / 2,
    );
  });

  it("is provisional exactly when its data is invented", () => {
    expect(file.provisional).toBe(file.reference === undefined);
  });
});

/**
 * Golden bracket (E3, N7): the pools above, then every knockout result in the order it
 * was played. Each line must be for the teams the bracket has in that slot by then, and
 * the final placings must match. PROVISIONAL, like the pool files.
 */
interface GoldenBracket {
  description: string;
  provisional: boolean;
  pools: string;
  decisions: Record<string, string[][]>;
  seeding: "default";
  results: string[];
  expectedPlacings: string[];
}

const KNOCKOUT_LINE =
  /^(.+?): (.+?) (\d+)-(\d+) (.+?)(?:, (aet|(\d+)-(\d+) pens|(.+) forfeited))?$/;

describe("golden bracket u11-provisional-bracket.json (provisional)", () => {
  const golden = bracketFile as GoldenBracket;
  const poolsFile = FILES[golden.pools];

  it("replays the knockout stage to the expected final placings", () => {
    if (!poolsFile) throw new Error(`No pools file ${golden.pools}`);
    const rules = poolsFile.rules === "default" ? DEFAULT_STANDINGS_RULES : poolsFile.rules;
    const positions = Object.entries(poolsFile.pools).map(([poolName, pool]) => {
      const standings = computeStandings({
        teamIds: pool.teams,
        fixtures: replay(poolName, pool),
        rules,
        decisions: [...(pool.decisions ?? []), ...(golden.decisions[poolName] ?? [])].map(
          (order) => ({ order }),
        ),
      });
      return { poolName, complete: standings.complete, rows: standings.rows };
    });
    const templates = generateBracketFixtures(POOLS_4X4_CUP8_PLATE8, DEFAULT_SEEDING_MAP, 25);
    const states: BracketFixtureState[] = templates.map((t) => ({
      code: t.code,
      home: t.home,
      away: t.away,
      result: null,
    }));

    for (const line of golden.results) {
      const m = KNOCKOUT_LINE.exec(line);
      if (!m) throw new Error(`Cannot read "${line}"`);
      const [, label, home, homeGoals, awayGoals, away, how, homePens, awayPens, forfeited] = m;
      const template = templates.find((t) => t.label === label);
      if (!template) throw new Error(`"${line}": no fixture ${label}`);
      const sides = resolveBracket(positions, states).get(template.code);
      expect(`${label}: ${sides?.homeTeamId} v ${sides?.awayTeamId}`).toBe(
        `${label}: ${home} v ${away}`,
      );
      const score: KnockoutScore = forfeited
        ? {
            outcome: "forfeit",
            forfeitedBy: forfeited === home ? "home" : "away",
            homeGoals: Number(homeGoals),
            awayGoals: Number(awayGoals),
          }
        : {
            outcome: "played",
            homeGoals: Number(homeGoals),
            awayGoals: Number(awayGoals),
            decidedBy: how === "aet" ? "extra-time" : homePens ? "penalties" : "normal",
            homePenalties: homePens ? Number(homePens) : null,
            awayPenalties: awayPens ? Number(awayPens) : null,
          };
      const state = states.find((s) => s.code === template.code);
      if (state) {
        state.result = {
          winner: knockoutWinner(score),
          homeTeamId: home ?? "",
          awayTeamId: away ?? "",
        };
      }
    }
    const placings = finalPlacings(resolveBracket(positions, states)).map(
      (p) => `${p.position} ${p.teamId ?? "?"}`,
    );
    expect(placings).toEqual(golden.expectedPlacings);
    expect(golden.provisional).toBe(true);
  });
});

/**
 * The same golden files through competitions in stages (decision 0012 §5): the templates
 * must give the same tables, the same knockout sides line by line, and the same placings.
 */
describe("golden files through stages (decision 0012)", () => {
  const stageResults = (
    structure: CompetitionStructure,
    draw: Record<string, string[]>,
    pools: Record<string, GoldenPool>,
  ) => {
    const fixtures = generateStageFixtures(structure);
    const resolution = resolveStructure(structure, {
      draw,
      results: new Map(),
      rules: DEFAULT_STANDINGS_RULES,
    });
    const results = new Map<string, StageResult>();
    for (const [poolName, pool] of Object.entries(pools)) {
      for (const f of replay(poolName, pool)) {
        if (!f.result) continue;
        const fixture = fixtures.find((x) => {
          const r = resolution.fixtures.get(x.code);
          return (
            x.group === poolName && r?.homeTeamId === f.homeTeamId && r.awayTeamId === f.awayTeamId
          );
        });
        if (!fixture) throw new Error(`No stage fixture for ${f.homeTeamId} v ${f.awayTeamId}`);
        results.set(fixture.code, {
          homeTeamId: f.homeTeamId,
          awayTeamId: f.awayTeamId,
          score: f.result,
          winner: null,
        });
      }
    }
    return { fixtures, results };
  };

  it.each([
    ["elite-2026-group-a-b.json", elite2026AB],
    ["elite-2026-group-c.json", elite2026C],
    ["elite-2026-group-d.json", elite2026D],
  ])("%s: one group then a final gives Cup Manager's table", (_name, file) => {
    const pool = (file as GoldenFile).pools.A;
    if (!pool) throw new Error("No group A");
    const structure = groupFinalTemplate(pool.teams.length);
    const { results } = stageResults(structure, { A: pool.teams }, { A: pool });
    const table = resolveStructure(structure, {
      draw: { A: pool.teams },
      results,
      rules: DEFAULT_STANDINGS_RULES,
    }).groups.get("A")?.standings;
    const lines = (table?.rows ?? []).map(
      (r) =>
        `${r.position}${r.tied ? "=" : ""} ${r.teamId} | ${r.played} ${r.won} ${r.drawn} ${r.lost} | ${r.goalsFor}-${r.goalsAgainst} | ${r.points}`,
    );
    expect(lines).toEqual(pool.expected);
  });

  it("u11-provisional-bracket.json: 4 pools of 4 then Cup and Plate, line by line", () => {
    const golden = bracketFile as GoldenBracket;
    const poolsFile = u11 as GoldenFile;
    const structure = poolsCupPlateTemplate();
    const draw = Object.fromEntries(
      Object.entries(poolsFile.pools).map(([p, pool]) => [p, pool.teams]),
    );
    const { fixtures, results } = stageResults(structure, draw, poolsFile.pools);
    const decisions = Object.fromEntries(
      Object.entries(poolsFile.pools).map(([p, pool]) => [
        p,
        [...(pool.decisions ?? []), ...(golden.decisions[p] ?? [])].map((order) => ({ order })),
      ]),
    );
    const rules = poolsFile.rules === "default" ? DEFAULT_STANDINGS_RULES : poolsFile.rules;
    const input = () => ({ draw, results, rules, decisions });
    for (const line of golden.results) {
      const m = KNOCKOUT_LINE.exec(line);
      if (!m) throw new Error(`Cannot read "${line}"`);
      const [
        ,
        label,
        home = "",
        homeGoals,
        awayGoals,
        away = "",
        how,
        homePens,
        awayPens,
        forfeited,
      ] = m;
      const fixture = fixtures.find((f) => f.label === label);
      if (!fixture) throw new Error(`"${line}": no fixture ${label}`);
      const sides = resolveStructure(structure, input()).fixtures.get(fixture.code);
      expect(`${label}: ${sides?.homeTeamId} v ${sides?.awayTeamId}`).toBe(
        `${label}: ${home} v ${away}`,
      );
      const score: KnockoutScore = forfeited
        ? {
            outcome: "forfeit",
            forfeitedBy: forfeited === home ? "home" : "away",
            homeGoals: Number(homeGoals),
            awayGoals: Number(awayGoals),
          }
        : {
            outcome: "played",
            homeGoals: Number(homeGoals),
            awayGoals: Number(awayGoals),
            decidedBy: how === "aet" ? "extra-time" : homePens ? "penalties" : "normal",
            homePenalties: homePens ? Number(homePens) : null,
            awayPenalties: awayPens ? Number(awayPens) : null,
          };
      results.set(fixture.code, {
        homeTeamId: home,
        awayTeamId: away,
        score: { homeGoals: Number(homeGoals), awayGoals: Number(awayGoals) },
        winner: knockoutWinner(score),
      });
    }
    const placings = resolveStructure(structure, input()).placings.map(
      (p) => `${p.position} ${p.teamId ?? "?"}`,
    );
    expect(placings).toEqual(golden.expectedPlacings);
  });
});
