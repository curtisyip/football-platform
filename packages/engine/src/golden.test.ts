import { describe, expect, it } from "vitest";
import otherRules from "./golden/u11-provisional-other-rules.json" with { type: "json" };
import u11 from "./golden/u11-provisional.json" with { type: "json" };
import { generatePoolFixtures } from "./fixtures.js";
import {
  computeStandings,
  DEFAULT_STANDINGS_RULES,
  type PoolFixtureResult,
  type StandingsRules,
} from "./standings.js";

/**
 * Golden-file tests (H3, N7): replay a whole age group's pool results and compare the
 * tables line by line with the expected ones in ./golden. PROVISIONAL: invented data until
 * the organiser's reference arrives (decision 0006; golden/README.md).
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
  rules: "default" | StandingsRules;
  pools: Record<string, GoldenPool>;
}

const FILES: Record<string, GoldenFile> = {
  "u11-provisional.json": u11 as GoldenFile,
  "u11-provisional-other-rules.json": otherRules as GoldenFile,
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

describe.each(Object.entries(FILES))("golden standings %s (provisional)", (_name, file) => {
  const rules = file.rules === "default" ? DEFAULT_STANDINGS_RULES : file.rules;

  it.each(Object.entries(file.pools))("pool %s", (poolName, pool) => {
    const standings = computeStandings({
      teamIds: pool.teams,
      fixtures: replay(poolName, pool),
      rules,
      decisions: (pool.decisions ?? []).map((order) => ({ order })),
    });
    const lines = standings.rows.map(
      (r) =>
        `${r.position}${r.tied ? "=" : ""} ${r.teamId} | ${r.played} ${r.won} ${r.drawn} ${r.lost} | ${r.goalsFor}-${r.goalsAgainst} | ${r.points} | ${r.separatedBy ?? "tied"}`,
    );
    expect(lines).toEqual(pool.expected);
    expect(standings.complete).toBe(
      pool.results.length === (pool.teams.length * (pool.teams.length - 1)) / 2,
    );
  });

  it("is marked provisional until real data replaces it", () => {
    expect(file.provisional).toBe(true);
  });
});
