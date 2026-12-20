/**
 * Pool fixture generation (E1; decision 0005 §2). Pure: no clock, no randomness, so the
 * same draw always gives the same fixtures.
 */

export interface Pairing {
  round: number;
  /** Draw positions, 1-based. The lower position is listed first (home). */
  home: number;
  away: number;
}

/**
 * Single round robin for `teamCount` teams by the circle method. Rounds are ordered so
 * that a pool of 4 plays 1v2 and 3v4, then 1v3 and 2v4, then 1v4 and 2v3. With an odd
 * count, one team has a bye each round (no pairing is produced for it).
 */
export function roundRobin(teamCount: number): Pairing[] {
  if (!Number.isInteger(teamCount) || teamCount < 2) {
    throw new Error(`A round robin needs at least 2 teams, not ${teamCount}.`);
  }
  const BYE = 0;
  let ring = Array.from({ length: teamCount }, (_, i) => i + 1);
  if (teamCount % 2 === 1) ring.push(BYE);
  const size = ring.length;
  const rounds: [number, number][][] = [];

  for (let r = 0; r < size - 1; r++) {
    const round: [number, number][] = [];
    for (let i = 0; i < size / 2; i++) {
      const a = ring[i] ?? BYE;
      const b = ring[size - 1 - i] ?? BYE;
      if (a !== BYE && b !== BYE) round.push(a < b ? [a, b] : [b, a]);
    }
    rounds.push(round.sort((x, y) => x[0] - y[0]));
    // Keep the first position fixed; rotate the rest one step to the right.
    const [fixed = BYE, ...rest] = ring;
    ring = [fixed, rest[rest.length - 1] ?? BYE, ...rest.slice(0, -1)];
  }

  // The circle method yields 1v2 last; reversing gives the conventional order.
  return rounds
    .reverse()
    .flatMap((round, index) => round.map(([home, away]) => ({ round: index + 1, home, away })));
}

export interface PoolForFixtures {
  poolId: string;
  poolName: string;
  teams: readonly { teamId: string; position: number }[];
}

export interface GeneratedFixture {
  poolId: string;
  round: number;
  /** Order through the age group: round 1 of every pool, then round 2, and so on. */
  sequence: number;
  label: string;
  homeTeamId: string;
  awayTeamId: string;
}

/**
 * Fixtures for every pool of an age group. Pools are taken in the order given; teams
 * are paired by draw position, which must be 1 to n with no gaps or repeats.
 */
export function generatePoolFixtures(pools: readonly PoolForFixtures[]): GeneratedFixture[] {
  const perPool = pools.map((pool) => {
    const byPosition = new Map(pool.teams.map((t) => [t.position, t.teamId]));
    const positions = [...byPosition.keys()].sort((a, b) => a - b);
    const expected = pool.teams.map((_, i) => i + 1);
    if (byPosition.size !== pool.teams.length || positions.some((p, i) => p !== expected[i])) {
      throw new Error(`Pool ${pool.poolName} needs draw positions 1 to ${pool.teams.length}.`);
    }
    return roundRobin(pool.teams.length).map((pairing) => ({ pool, pairing, byPosition }));
  });

  const rounds = Math.max(0, ...perPool.flat().map((f) => f.pairing.round));
  const fixtures: GeneratedFixture[] = [];
  for (let round = 1; round <= rounds; round++) {
    for (const poolFixtures of perPool) {
      for (const { pool, pairing, byPosition } of poolFixtures.filter(
        (f) => f.pairing.round === round,
      )) {
        fixtures.push({
          poolId: pool.poolId,
          round,
          sequence: fixtures.length + 1,
          label: `Pool ${pool.poolName}, round ${round}`,
          homeTeamId: byPosition.get(pairing.home) ?? "",
          awayTeamId: byPosition.get(pairing.away) ?? "",
        });
      }
    }
  }
  return fixtures;
}

/**
 * Why a draw cannot be locked yet: each pool must hold between `size.min` and `size.max`
 * confirmed teams (exactly 4 in four pools of 4; 3 to 16 in one group), and every
 * confirmed team must be placed. An empty list means it is ready. These are blocks, not
 * warnings: the generator needs them.
 */
export function drawLockProblems(
  pools: readonly { poolName: string; teamCount: number }[],
  size: { min: number; max: number },
  unplacedTeams: number,
): string[] {
  const problems = pools
    .filter((pool) => pool.teamCount < size.min || pool.teamCount > size.max)
    .map((pool) =>
      size.min === size.max
        ? `Pool ${pool.poolName} has ${pool.teamCount} of ${size.min} teams.`
        : `Pool ${pool.poolName} has ${pool.teamCount} ${pool.teamCount === 1 ? "team" : "teams"}; it needs ${size.min} to ${size.max}.`,
    );
  if (unplacedTeams > 0) {
    problems.push(
      `${unplacedTeams} confirmed ${unplacedTeams === 1 ? "team is" : "teams are"} not in a pool.`,
    );
  }
  return problems;
}
