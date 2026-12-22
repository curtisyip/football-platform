/**
 * The seeded draw (D1, D2; decision 0013). Teams are ranked by seed and drawn in pots:
 * as many teams per pot as there are pools with room, one to each pool, in random order.
 * Seeds 1 to 4 make pot 1 with four pools, 5 to 8 pot 2, and so on; unseeded teams come
 * after the seeded ones in random order, so with no seeds the draw is simply random.
 *
 * Pure: the randomness comes from the draw number, so the same teams, seeds, pools and
 * number always give the same draw (the D2 test).
 */

export interface DrawTeam {
  id: string;
  name: string;
  seed: number | null;
}

/** A pool the draw fills, in order, with how many teams it holds. */
export interface DrawPool {
  name: string;
  capacity: number;
}

export interface DrawPlacement {
  teamId: string;
  poolName: string;
  /** Position in the pool, 1 up: the pot the team was drawn from. */
  position: number;
  /** 1 for the first pot. */
  pot: number;
}

export interface DrawProposal {
  /** Empty when there are problems. */
  placements: DrawPlacement[];
  /** Why no draw can be made. */
  problems: string[];
  /** Worth knowing, not blocking: e.g. two teams share a seed. */
  notes: string[];
}

/** The largest draw number; small enough to read out and type back in. */
export const MAX_DRAW_NUMBER = 999_999;

/** A draw number is a whole number from 1 to MAX_DRAW_NUMBER. */
export function isDrawNumber(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && n <= MAX_DRAW_NUMBER;
}

/** Mulberry32: a small, well-known 32-bit generator. Returns numbers in [0, 1). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher-Yates with the given generator; returns a new array. */
function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

/**
 * Input order must not matter: teams are first put in a fixed order, by id. Plain code-unit
 * order, not locale order, so the browser and the server always agree.
 */
const byId = (a: DrawTeam, b: DrawTeam) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function proposeDraw(
  teams: readonly DrawTeam[],
  pools: readonly DrawPool[],
  drawNumber: number,
): DrawProposal {
  const problems: string[] = [];
  const notes: string[] = [];
  if (!isDrawNumber(drawNumber)) {
    problems.push(`The draw number must be a whole number from 1 to ${MAX_DRAW_NUMBER}.`);
  }
  if (pools.length === 0) problems.push("There are no pools to draw into.");
  if (teams.length === 0) problems.push("There are no confirmed teams to draw.");
  const room = pools.reduce((sum, p) => sum + p.capacity, 0);
  if (pools.length > 0 && teams.length > room) {
    problems.push(`There are ${teams.length} teams, but the pools hold ${room}.`);
  }
  if (problems.length > 0) return { placements: [], problems, notes };

  const random = seededRandom(drawNumber);
  const sorted = [...teams].sort(byId);

  // Seeded teams by seed; teams sharing a seed are ordered at random among themselves.
  const bySeed = new Map<number, DrawTeam[]>();
  for (const t of sorted) {
    if (t.seed !== null) bySeed.set(t.seed, [...(bySeed.get(t.seed) ?? []), t]);
  }
  const order: DrawTeam[] = [];
  for (const seed of [...bySeed.keys()].sort((a, b) => a - b)) {
    const same = bySeed.get(seed) ?? [];
    if (same.length > 1) {
      notes.push(
        `Seed ${seed} is given to ${same.length} teams (${same.map((t) => t.name).join(", ")}); the draw orders them at random.`,
      );
    }
    order.push(...shuffle(same, random));
  }
  order.push(
    ...shuffle(
      sorted.filter((t) => t.seed === null),
      random,
    ),
  );

  const filled = new Map(pools.map((p) => [p.name, 0]));
  const placements: DrawPlacement[] = [];
  let next = 0;
  for (let pot = 1; next < order.length; pot++) {
    const open = pools.filter((p) => (filled.get(p.name) ?? 0) < p.capacity);
    for (const pool of shuffle(open, random)) {
      const team = order[next];
      if (!team) break;
      next++;
      const position = (filled.get(pool.name) ?? 0) + 1;
      filled.set(pool.name, position);
      placements.push({ teamId: team.id, poolName: pool.name, position, pot });
    }
  }
  const poolOrder = new Map(pools.map((p, i) => [p.name, i]));
  placements.sort(
    (a, b) =>
      (poolOrder.get(a.poolName) ?? 0) - (poolOrder.get(b.poolName) ?? 0) ||
      a.position - b.position,
  );
  return { placements, problems, notes };
}
