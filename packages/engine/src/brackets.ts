/**
 * Cup and Plate brackets (E2 to E5; decision 0008). Pure: bracket fixtures are generated
 * from the format and the seeding map, and their sides are resolved from pool standings
 * and knockout results every time. Resolved sides are never stored.
 */
import type { AgeGroupFormat } from "./formats.js";

export type BracketName = "CUP" | "PLATE";
export const BRACKETS: readonly BracketName[] = ["CUP", "PLATE"];
export const BRACKET_LABELS: Record<BracketName, string> = { CUP: "Cup", PLATE: "Plate" };

/** Where a bracket side comes from (domain model: placeholder rule). */
export type SideSource =
  | { kind: "pool"; poolName: string; position: number }
  | { kind: "winner"; code: string }
  | { kind: "loser"; code: string };

const POOL_SOURCE = /^([A-Z])([1-9])$/;
const RESULT_SOURCE = /^([WL]) ([A-Z0-9-]+)$/;

/** Compact text for storage: "A1", "W CUP-QF1", "L CUP-SF2". */
export function formatSource(source: SideSource): string {
  if (source.kind === "pool") return `${source.poolName}${source.position}`;
  return `${source.kind === "winner" ? "W" : "L"} ${source.code}`;
}

export function parseSource(text: string): SideSource {
  const pool = POOL_SOURCE.exec(text);
  if (pool) return { kind: "pool", poolName: pool[1] ?? "", position: Number(pool[2]) };
  const result = RESULT_SOURCE.exec(text);
  if (result) return { kind: result[1] === "W" ? "winner" : "loser", code: result[2] ?? "" };
  throw new Error(`Not a bracket side: "${text}"`);
}

const ORDINALS = ["", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th"];

/** The rule in words, for a side not known yet: "2nd in Pool B", "Winner Cup QF1". */
export function describeSource(source: SideSource, labelOf: (code: string) => string): string {
  if (source.kind === "pool") {
    return `${ORDINALS[source.position] ?? `#${source.position}`} in Pool ${source.poolName}`;
  }
  return `${source.kind === "winner" ? "Winner" : "Loser"} ${labelOf(source.code)}`;
}

// --- Seeding map (E5, B3) -------------------------------------------------------------

/** Quarter-final pairings per bracket, as pool positions ("A1" is 1st in Pool A). */
export interface SeedingMap {
  cup: readonly (readonly [string, string])[];
  plate: readonly (readonly [string, string])[];
}

/**
 * Default [CONFIRM] (decision 0008 §2): pool winners A and B meet only in the final, and
 * two teams from one pool start in opposite halves.
 */
export const DEFAULT_SEEDING_MAP: SeedingMap = {
  cup: [
    ["A1", "B2"],
    ["C1", "D2"],
    ["B1", "A2"],
    ["D1", "C2"],
  ],
  plate: [
    ["A3", "B4"],
    ["C3", "D4"],
    ["B3", "A4"],
    ["D3", "C4"],
  ],
};

/** Which pool positions each bracket takes in a format with four pools of four. */
function bracketPositions(format: AgeGroupFormat): Record<BracketName, string[]> {
  const of = (positions: number[]) =>
    format.poolNames.flatMap((pool) => positions.map((p) => `${pool}${p}`));
  return { CUP: of([1, 2]), PLATE: of([3, 4]) };
}

/** Plain-language problems with a seeding map; empty when it can be used. */
export function seedingMapProblems(map: SeedingMap, format: AgeGroupFormat): string[] {
  const problems: string[] = [];
  const allowed = bracketPositions(format);
  for (const bracket of BRACKETS) {
    const label = BRACKET_LABELS[bracket];
    const pairs = bracket === "CUP" ? map.cup : map.plate;
    if (pairs.length !== 4) {
      problems.push(`The ${label} needs 4 quarter-finals.`);
      continue;
    }
    const used = pairs.flat();
    const expected = allowed[bracket];
    const wrong = used.filter((p) => !expected.includes(p));
    if (wrong.length > 0) {
      problems.push(
        `The ${label} takes ${expected.join(", ")}; ${[...new Set(wrong)].join(", ")} cannot be used in it.`,
      );
    }
    const repeated = used.filter((p, i) => used.indexOf(p) !== i);
    if (repeated.length > 0) {
      problems.push(`${[...new Set(repeated)].join(", ")} appears more than once in the ${label}.`);
    }
    const missing = expected.filter((p) => !used.includes(p));
    if (wrong.length === 0 && repeated.length === 0 && missing.length > 0) {
      problems.push(`The ${label} is missing ${missing.join(", ")}.`);
    }
  }
  return problems;
}

// --- Generation (E2) ------------------------------------------------------------------

export interface BracketFixtureTemplate {
  /** Unique in the age group, e.g. "CUP-QF1". Sources refer to fixtures by code. */
  code: string;
  bracket: BracketName;
  /** 1: quarter-finals, 2: semi-finals, 3: final and placement matches. */
  round: number;
  /** Order through the age group, after the pool fixtures. */
  sequence: number;
  label: string;
  home: SideSource;
  away: SideSource;
}

const winner = (code: string): SideSource => ({ kind: "winner", code });
const loser = (code: string): SideSource => ({ kind: "loser", code });

/**
 * The 12 fixtures of each bracket (decision 0008 §1): quarter-finals, semi-finals and
 * 5th–8th semis, then the final and the 3rd, 5th and 7th place matches. Sequences
 * continue from `firstSequence`, round by round, Cup before Plate.
 */
export function generateBracketFixtures(
  format: AgeGroupFormat,
  seeding: SeedingMap,
  firstSequence: number,
): BracketFixtureTemplate[] {
  const problems = seedingMapProblems(seeding, format);
  if (problems.length > 0) throw new Error(problems.join(" "));

  type Draft = Omit<BracketFixtureTemplate, "sequence">;
  const rounds: Draft[][] = [[], [], []];
  for (const bracket of BRACKETS) {
    const b = BRACKET_LABELS[bracket];
    const c = (suffix: string) => `${bracket}-${suffix}`;
    const pairs = bracket === "CUP" ? seeding.cup : seeding.plate;
    pairs.forEach(([home, away], i) => {
      rounds[0]?.push({
        code: c(`QF${i + 1}`),
        bracket,
        round: 1,
        label: `${b} QF${i + 1}`,
        home: parseSource(home),
        away: parseSource(away),
      });
    });
    rounds[1]?.push(
      {
        code: c("SF1"),
        bracket,
        round: 2,
        label: `${b} SF1`,
        home: winner(c("QF1")),
        away: winner(c("QF2")),
      },
      {
        code: c("SF2"),
        bracket,
        round: 2,
        label: `${b} SF2`,
        home: winner(c("QF3")),
        away: winner(c("QF4")),
      },
      {
        code: c("PSF1"),
        bracket,
        round: 2,
        label: `${b} 5th–8th semi 1`,
        home: loser(c("QF1")),
        away: loser(c("QF2")),
      },
      {
        code: c("PSF2"),
        bracket,
        round: 2,
        label: `${b} 5th–8th semi 2`,
        home: loser(c("QF3")),
        away: loser(c("QF4")),
      },
    );
    rounds[2]?.push(
      {
        code: c("F"),
        bracket,
        round: 3,
        label: `${b} final`,
        home: winner(c("SF1")),
        away: winner(c("SF2")),
      },
      {
        code: c("3RD"),
        bracket,
        round: 3,
        label: `${b} 3rd place`,
        home: loser(c("SF1")),
        away: loser(c("SF2")),
      },
      {
        code: c("5TH"),
        bracket,
        round: 3,
        label: `${b} 5th place`,
        home: winner(c("PSF1")),
        away: winner(c("PSF2")),
      },
      {
        code: c("7TH"),
        bracket,
        round: 3,
        label: `${b} 7th place`,
        home: loser(c("PSF1")),
        away: loser(c("PSF2")),
      },
    );
  }
  const ordered = rounds.flatMap((round) =>
    [...round].sort((x, y) => BRACKETS.indexOf(x.bracket) - BRACKETS.indexOf(y.bracket)),
  );
  return ordered.map((f, i) => ({ ...f, sequence: firstSequence + i }));
}

// --- Knockout results (G3) ------------------------------------------------------------

export type Decider = "normal" | "extra-time" | "penalties";

export interface KnockoutScore {
  outcome: "played" | "forfeit";
  /** For a forfeit: the side that forfeited. */
  forfeitedBy?: "home" | "away" | null;
  homeGoals: number;
  awayGoals: number;
  /** How a played match was decided. */
  decidedBy?: Decider | null;
  homePenalties?: number | null;
  awayPenalties?: number | null;
}

/** Plain-language problems with a knockout result; empty when it names a winner. */
export function knockoutResultProblems(score: KnockoutScore): string[] {
  if (score.outcome === "forfeit") return [];
  const level = score.homeGoals === score.awayGoals;
  const hasPenalties = score.homePenalties != null && score.awayPenalties != null;
  if (score.decidedBy === "penalties") {
    if (!level) return ["A match decided on penalties ends level before the shoot-out."];
    if (!hasPenalties) return ["Enter the penalty shoot-out score."];
    if (score.homePenalties === score.awayPenalties) {
      return ["A penalty shoot-out cannot end level."];
    }
    return [];
  }
  if (hasPenalties) return ["Penalties are recorded only for a match decided on penalties."];
  if (level) return ["A knockout match needs a winner: record extra time or penalties."];
  return [];
}

/** The winning side of a knockout result. Throws if the result names no winner. */
export function knockoutWinner(score: KnockoutScore): "home" | "away" {
  const problems = knockoutResultProblems(score);
  if (problems.length > 0) throw new Error(problems.join(" "));
  if (score.outcome === "forfeit") return score.forfeitedBy === "home" ? "away" : "home";
  if (score.homeGoals !== score.awayGoals) {
    return score.homeGoals > score.awayGoals ? "home" : "away";
  }
  return (score.homePenalties ?? 0) > (score.awayPenalties ?? 0) ? "home" : "away";
}

// --- Resolution (E3) ------------------------------------------------------------------

/** What the bracket needs from one pool's standings. */
export interface PoolPositions {
  poolName: string;
  /** Positions are final only when every pool fixture has a result. */
  complete: boolean;
  rows: readonly { teamId: string; position: number; tied: boolean }[];
}

export interface BracketFixtureState {
  code: string;
  home: SideSource;
  away: SideSource;
  /** The knockout result, with the teams it was entered for. */
  result: { winner: "home" | "away"; homeTeamId: string; awayTeamId: string } | null;
}

export interface ResolvedFixture {
  code: string;
  homeTeamId: string | null;
  awayTeamId: string | null;
  /** Known only when the result stands for the teams now in the fixture. */
  winnerTeamId: string | null;
  loserTeamId: string | null;
  /** The result was entered for other teams than the ones now in the fixture. */
  resultForOtherTeams: boolean;
}

export type ResolvedBracket = Map<string, ResolvedFixture>;

/**
 * Resolves every bracket side. A pool position is known when the pool is complete and no
 * unresolved tie covers it; a winner or loser when that fixture has a result for the
 * teams now in it. Anything else stays unknown (null), never guessed.
 */
export function resolveBracket(
  pools: readonly PoolPositions[],
  fixtures: readonly BracketFixtureState[],
): ResolvedBracket {
  const poolByName = new Map(pools.map((p) => [p.poolName, p]));
  const fixtureByCode = new Map(fixtures.map((f) => [f.code, f]));
  const resolved: ResolvedBracket = new Map();
  const visiting = new Set<string>();

  const side = (source: SideSource): string | null => {
    if (source.kind === "pool") {
      const pool = poolByName.get(source.poolName);
      if (!pool?.complete) return null;
      const row = pool.rows.find((r) => r.position === source.position && !r.tied);
      return row?.teamId ?? null;
    }
    const from = resolve(source.code);
    return source.kind === "winner" ? from.winnerTeamId : from.loserTeamId;
  };

  const resolve = (code: string): ResolvedFixture => {
    const done = resolved.get(code);
    if (done) return done;
    const fixture = fixtureByCode.get(code);
    if (!fixture) throw new Error(`Unknown bracket fixture: ${code}`);
    if (visiting.has(code)) throw new Error(`Bracket fixture ${code} depends on itself.`);
    visiting.add(code);
    const homeTeamId = side(fixture.home);
    const awayTeamId = side(fixture.away);
    const result = fixture.result;
    const stands =
      result !== null &&
      homeTeamId !== null &&
      awayTeamId !== null &&
      result.homeTeamId === homeTeamId &&
      result.awayTeamId === awayTeamId;
    const winnerTeamId = stands ? (result.winner === "home" ? homeTeamId : awayTeamId) : null;
    const loserTeamId = stands ? (result.winner === "home" ? awayTeamId : homeTeamId) : null;
    const entry: ResolvedFixture = {
      code,
      homeTeamId,
      awayTeamId,
      winnerTeamId,
      loserTeamId,
      resultForOtherTeams: result !== null && !stands,
    };
    visiting.delete(code);
    resolved.set(code, entry);
    return entry;
  };

  for (const f of fixtures) resolve(f.code);
  return resolved;
}

export interface BracketSlotChange {
  code: string;
  side: "home" | "away";
  before: string | null;
  after: string | null;
}

/** The bracket sides that differ between two resolutions of the same fixtures. */
export function compareBrackets(
  before: ResolvedBracket,
  after: ResolvedBracket,
): BracketSlotChange[] {
  const changes: BracketSlotChange[] = [];
  for (const [code, b] of before) {
    const a = after.get(code);
    if (!a) throw new Error(`Bracket fixture ${code} is missing after the change.`);
    if (b.homeTeamId !== a.homeTeamId) {
      changes.push({ code, side: "home", before: b.homeTeamId, after: a.homeTeamId });
    }
    if (b.awayTeamId !== a.awayTeamId) {
      changes.push({ code, side: "away", before: b.awayTeamId, after: a.awayTeamId });
    }
  }
  return changes;
}

export interface CascadeFixture extends BracketFixtureState {
  /** Kicked off with no result yet. */
  started: boolean;
}

export interface CascadeOutcome {
  /** Fixtures whose result must be cleared because it was for teams no longer in them. */
  clearResults: string[];
  /** Kicked-off fixtures whose teams change, so their kick-off is undone. */
  undoKickOffs: string[];
  /** The bracket once those are cleared. */
  resolved: ResolvedBracket;
}

/**
 * What a change does to knockout matches already under way (decision 0008 §5). `before`
 * is the bracket as it stands; `after` has the change applied (new pool positions or a
 * changed knockout result). A result that stood before and no longer stands is cleared,
 * and so on down the bracket; a kicked-off match whose teams change has its kick-off
 * undone. Results that already did not stand before are left alone.
 */
export function bracketCascade(
  before: { pools: readonly PoolPositions[]; fixtures: readonly CascadeFixture[] },
  after: { pools: readonly PoolPositions[]; fixtures: readonly CascadeFixture[] },
): CascadeOutcome {
  const was = resolveBracket(before.pools, before.fixtures);
  let fixtures = after.fixtures.map((f) => ({ ...f }));
  const clearResults: string[] = [];
  const undoKickOffs: string[] = [];
  for (;;) {
    const now = resolveBracket(after.pools, fixtures);
    let changed = false;
    fixtures = fixtures.map((f) => {
      const b = was.get(f.code);
      const a = now.get(f.code);
      if (!b || !a) return f;
      const sidesChanged = b.homeTeamId !== a.homeTeamId || b.awayTeamId !== a.awayTeamId;
      if (f.result && a.resultForOtherTeams && !b.resultForOtherTeams) {
        clearResults.push(f.code);
        changed = true;
        return { ...f, result: null, started: false };
      }
      if (f.started && !f.result && sidesChanged && !undoKickOffs.includes(f.code)) {
        undoKickOffs.push(f.code);
        changed = true;
        return { ...f, started: false };
      }
      return f;
    });
    if (!changed) return { clearResults, undoKickOffs, resolved: now };
  }
}

// --- Final placings -------------------------------------------------------------------

const PLACING_MATCHES = ["F", "3RD", "5TH", "7TH"] as const;

/**
 * Final positions 1 to 16 (decision 0008 §6): Cup final, 3rd, 5th and 7th place, then
 * the Plate the same way. A position is null until its match has a standing result.
 */
export function finalPlacings(
  resolved: ResolvedBracket,
): { position: number; teamId: string | null }[] {
  return BRACKETS.flatMap((bracket, b) =>
    PLACING_MATCHES.flatMap((suffix, m) => {
      const f = resolved.get(`${bracket}-${suffix}`);
      const first = b * 8 + m * 2 + 1;
      return [
        { position: first, teamId: f?.winnerTeamId ?? null },
        { position: first + 1, teamId: f?.loserTeamId ?? null },
      ];
    }),
  );
}
