/**
 * Competitions in stages (B2, B5, E1 to E4; decision 0012). Pure: the structure is data,
 * fixtures are generated from it, and every slot is resolved from the draw and the
 * results each time. Resolved teams are never stored.
 *
 * A stage holds round-robin groups and single matches. Each slot (a place in a group, or
 * a side of a match) has a source: the draw, a fixed team, a position in a group, or the
 * winner or loser of a match.
 */
import { DEFAULT_SEEDING_MAP, parseSource, type SeedingMap, type SideSource } from "./brackets.js";
import { roundRobin } from "./fixtures.js";
import {
  computeStandings,
  type PoolResult,
  type Standings,
  type StandingsRules,
  type TieDecision,
} from "./standings.js";

// --- Structure ------------------------------------------------------------------------

export type SlotSource =
  /** Filled by pool placement before the draw is locked: first-stage groups only. */
  | { kind: "draw" }
  /** A fixed team, such as a set pairing in a league's inter-group round. */
  | { kind: "team"; teamId: string }
  /** The team finishing in `position` (1-based) of a group. */
  | { kind: "position"; group: string; position: number }
  | { kind: "winner"; match: string }
  | { kind: "loser"; match: string };

export interface GroupSpec {
  /** Unique in the competition, e.g. "A", "CUP-G". Sources refer to groups by code. */
  code: string;
  /** Shown to people, e.g. "Pool A", "Cup group". */
  name: string;
  size: number;
  /** How many times everyone plays everyone: 1 (default) or more. */
  rounds: number;
  /** Where each place in the group comes from, in draw order; all "draw" in a first stage. */
  slots: readonly SlotSource[];
}

export interface MatchSpec {
  /** Unique in the competition, e.g. "CUP-QF1". Sources refer to matches by code. */
  code: string;
  label: string;
  home: SlotSource;
  away: SlotSource;
  /** May end level (a league fixture); otherwise it needs a winner, as a knockout does. */
  drawAllowed: boolean;
  /** Where it is shown within its stage, e.g. "Cup" or "Plate"; the stage's name if unset. */
  section?: string | undefined;
}

export interface StageSpec {
  code: string;
  name: string;
  groups: readonly GroupSpec[];
  matches: readonly MatchSpec[];
}

export interface Placing {
  position: number;
  source: SlotSource;
}

export interface CompetitionStructure {
  stages: readonly StageSpec[];
  /** Final positions, as sources (decision 0012 §4). May be empty. */
  placings: readonly Placing[];
}

const ORDINALS = ["", "1st", "2nd", "3rd"];
export const ordinal = (n: number) => ORDINALS[n] ?? `${n}th`;

/** A source in words, for a slot not known yet: "2nd in Pool B", "Winner of Cup QF1". */
export function describeSlot(source: SlotSource, structure: CompetitionStructure): string {
  switch (source.kind) {
    case "draw":
      return "Placed in the draw";
    case "team":
      return "A set team";
    case "position": {
      const group = findGroup(structure, source.group);
      return `${ordinal(source.position)} in ${group?.name ?? source.group}`;
    }
    case "winner":
    case "loser": {
      const match = findMatch(structure, source.match);
      return `${source.kind === "winner" ? "Winner" : "Loser"} ${match?.label ?? source.match}`;
    }
  }
}

function findGroup(structure: CompetitionStructure, code: string): GroupSpec | undefined {
  for (const stage of structure.stages) {
    const group = stage.groups.find((g) => g.code === code);
    if (group) return group;
  }
  return undefined;
}

function findMatch(structure: CompetitionStructure, code: string): MatchSpec | undefined {
  for (const stage of structure.stages) {
    const match = stage.matches.find((m) => m.code === code);
    if (match) return match;
  }
  return undefined;
}

const sourceKey = (s: SlotSource): string | null => {
  switch (s.kind) {
    case "draw":
      return null;
    case "team":
      return `team ${s.teamId}`;
    case "position":
      return `${s.group}#${s.position}`;
    case "winner":
      return `W ${s.match}`;
    case "loser":
      return `L ${s.match}`;
  }
};

/**
 * Plain-language problems with a structure; empty when fixtures can be generated from it.
 * Sources may refer to groups and matches of earlier stages, and a match may also refer
 * to a group or an earlier match of its own stage (a Cup group, then its final).
 */
export function structureProblems(structure: CompetitionStructure): string[] {
  const problems: string[] = [];
  if (structure.stages.length === 0) return ["Add at least one stage."];

  const codes = new Set<string>();
  const groupSize = new Map<string, number>();
  const groupStage = new Map<string, number>();
  const matchAt = new Map<string, [number, number]>();
  structure.stages.forEach((stage, s) => {
    if (stage.groups.length + stage.matches.length === 0) {
      problems.push(`${stage.name} has no groups or matches.`);
    }
    for (const g of stage.groups) {
      if (codes.has(g.code)) problems.push(`The code ${g.code} is used twice.`);
      codes.add(g.code);
      groupSize.set(g.code, g.size);
      groupStage.set(g.code, s);
    }
    stage.matches.forEach((m, i) => {
      if (codes.has(m.code)) problems.push(`The code ${m.code} is used twice.`);
      codes.add(m.code);
      matchAt.set(m.code, [s, i]);
    });
  });

  /** Where a slot may draw from: groups of earlier stages; for a match, its own stage too. */
  const check = (source: SlotSource, where: string, stage: number, matchIndex: number | null) => {
    if (source.kind === "draw") {
      if (stage !== 0 || matchIndex !== null) {
        problems.push(`${where}: only groups of the first stage are filled by the draw.`);
      }
      return;
    }
    if (source.kind === "team") return;
    if (source.kind === "position") {
      const size = groupSize.get(source.group);
      const from = groupStage.get(source.group);
      if (size === undefined || from === undefined) {
        problems.push(`${where}: there is no group ${source.group}.`);
      } else if (!Number.isInteger(source.position) || source.position < 1) {
        problems.push(`${where}: a position starts at 1.`);
      } else if (source.position > size) {
        problems.push(`${where}: ${source.group} has only ${size} places.`);
      } else if (from > stage || (from === stage && matchIndex === null)) {
        problems.push(`${where}: ${source.group} is not played before it.`);
      }
      return;
    }
    const at = matchAt.get(source.match);
    if (!at) {
      problems.push(`${where}: there is no match ${source.match}.`);
    } else if (at[0] > stage || (at[0] === stage && (matchIndex === null || at[1] >= matchIndex))) {
      problems.push(`${where}: ${source.match} is not played before it.`);
    }
  };

  const used = new Map<string, string>();
  const useOnce = (source: SlotSource, where: string) => {
    const key = sourceKey(source);
    if (key === null) return;
    const first = used.get(key);
    if (first) problems.push(`${where} and ${first} take the same team.`);
    else used.set(key, where);
  };

  structure.stages.forEach((stage, s) => {
    for (const g of stage.groups) {
      if (!Number.isInteger(g.size) || g.size < 2) {
        problems.push(`${g.name} needs at least 2 teams.`);
      }
      if (!Number.isInteger(g.rounds) || g.rounds < 1) {
        problems.push(`${g.name} plays at least one round robin.`);
      }
      if (g.slots.length !== g.size) {
        problems.push(`${g.name} has ${g.size} places but ${g.slots.length} sources.`);
      }
      g.slots.forEach((slot, i) => {
        const where = `${g.name}, place ${i + 1}`;
        check(slot, where, s, null);
        useOnce(slot, where);
      });
    }
    stage.matches.forEach((m, i) => {
      for (const [side, slot] of [
        ["home", m.home],
        ["away", m.away],
      ] as const) {
        const where = `${m.label} (${side})`;
        check(slot, where, s, i);
        useOnce(slot, where);
      }
    });
  });

  const positions = structure.placings.map((p) => p.position);
  if (new Set(positions).size !== positions.length) {
    problems.push("A final position is listed twice.");
  }
  for (const p of structure.placings) {
    if (p.source.kind === "draw") problems.push(`Position ${p.position} needs a source.`);
    else check(p.source, `Position ${p.position}`, structure.stages.length, null);
  }
  return [...new Set(problems)];
}

// --- Generation (E1, E2) --------------------------------------------------------------

/** One side of a generated fixture: a place in a group, or a match's own source. */
export type FixtureSide = { kind: "place"; group: string; place: number } | SlotSource;

export interface StageFixture {
  /** Unique in the competition: "A-R1-1" for a group fixture, the match code otherwise. */
  code: string;
  stage: string;
  /** Set for a group fixture. */
  group: string | null;
  /** Round within the group (1 onwards; a second round robin continues the count). */
  round: number;
  /** Order through the competition: stage by stage, round by round, then the matches. */
  sequence: number;
  label: string;
  home: FixtureSide;
  away: FixtureSide;
  /** Group fixtures may end level (or go to a shoot-out); single matches need a winner. */
  drawAllowed: boolean;
  /** Where it is shown: a match's section, otherwise the stage's name. */
  section: string;
}

/**
 * Every fixture of the competition, numbered from `firstSequence`. A group plays a round
 * robin by draw place (circle method); a second round robin repeats it with home and away
 * turned round. Within a stage: round 1 of every group, then round 2, and so on, then the
 * stage's matches in order.
 */
export function generateStageFixtures(
  structure: CompetitionStructure,
  firstSequence = 1,
): StageFixture[] {
  const problems = structureProblems(structure);
  if (problems.length > 0) throw new Error(problems.join(" "));
  const fixtures: Omit<StageFixture, "sequence">[] = [];
  for (const stage of structure.stages) {
    const perGroup = stage.groups.map((g) => {
      const single = roundRobin(g.size);
      const perRound = Math.max(...single.map((p) => p.round));
      return Array.from({ length: g.rounds }, (_, leg) =>
        single.map((p) => ({
          group: g,
          round: leg * perRound + p.round,
          home: leg % 2 === 0 ? p.home : p.away,
          away: leg % 2 === 0 ? p.away : p.home,
        })),
      ).flat();
    });
    const rounds = Math.max(0, ...perGroup.flat().map((f) => f.round));
    for (let round = 1; round <= rounds; round++) {
      for (const list of perGroup) {
        list
          .filter((f) => f.round === round)
          .forEach((f) => {
            const n = list.filter((x) => x.round === round).indexOf(f) + 1;
            fixtures.push({
              code: `${f.group.code}-R${round}-${n}`,
              stage: stage.code,
              group: f.group.code,
              round,
              label: `${f.group.name}, round ${round}`,
              home: { kind: "place", group: f.group.code, place: f.home },
              away: { kind: "place", group: f.group.code, place: f.away },
              drawAllowed: true,
              section: stage.name,
            });
          });
      }
    }
    for (const m of stage.matches) {
      fixtures.push({
        code: m.code,
        stage: stage.code,
        group: null,
        round: 1,
        label: m.label,
        home: m.home,
        away: m.away,
        drawAllowed: m.drawAllowed,
        section: m.section ?? stage.name,
      });
    }
  }
  return fixtures.map((f, i) => ({ ...f, sequence: firstSequence + i }));
}

/**
 * What an organiser dates together (decision 0012 §7): each round of a stage's groups, and
 * each section of a stage's single matches (all of them when it names none). Fixture codes
 * in sequence order; slots in the order they are first played.
 */
export function matchDaySlots(
  structure: CompetitionStructure,
): { key: string; stage: string; label: string; codes: string[] }[] {
  const slots = new Map<string, { key: string; stage: string; label: string; codes: string[] }>();
  for (const f of generateStageFixtures(structure)) {
    const stage = structure.stages.find((s) => s.code === f.stage);
    if (!stage) continue;
    const key = f.group !== null ? `${f.stage}:R${f.round}` : `${f.stage}:${f.section}`;
    const single = stage.groups.length === 1 ? stage.groups[0] : undefined;
    const label =
      f.group !== null ? `${single ? single.name : stage.name}, round ${f.round}` : f.section;
    const slot = slots.get(key) ?? { key, stage: stage.name, label, codes: [] };
    slot.codes.push(f.code);
    slots.set(key, slot);
  }
  return [...slots.values()];
}

/** Fixtures per stage, for the preview before the draw is locked (B2). */
export function fixtureCounts(structure: CompetitionStructure): { stage: string; count: number }[] {
  const fixtures = generateStageFixtures(structure);
  return structure.stages.map((s) => ({
    stage: s.name,
    count: fixtures.filter((f) => f.stage === s.code).length,
  }));
}

// --- Resolution (E3) ------------------------------------------------------------------

/** A stored result, with the teams it was entered for. */
export interface StageResult {
  homeTeamId: string;
  awayTeamId: string;
  /** The score as it counts in a group table. */
  score: PoolResult;
  /** The winning side, when there is one (a single match always has one unless drawn). */
  winner: "home" | "away" | null;
}

export interface ResolutionInput {
  /** First-stage groups: their teams in draw order. */
  draw: Readonly<Record<string, readonly string[]>>;
  /** Results by fixture code. */
  results: ReadonlyMap<string, StageResult>;
  rules: StandingsRules;
  /** The organiser's tie decisions, by group code (H2). */
  decisions?: Readonly<Record<string, readonly TieDecision[]>>;
}

export interface ResolvedStageFixture {
  code: string;
  homeTeamId: string | null;
  awayTeamId: string | null;
  /** Known only when the result stands for the teams now in the fixture. */
  winnerTeamId: string | null;
  loserTeamId: string | null;
  /** The result was entered for other teams than the ones now in the fixture. */
  resultForOtherTeams: boolean;
}

export interface ResolvedGroup {
  code: string;
  /** The teams in draw order; null for a place not known yet. */
  teamIds: (string | null)[];
  /** The table, once every place is known; positions are final only when `complete`. */
  standings: Standings | null;
}

export interface Resolution {
  groups: Map<string, ResolvedGroup>;
  fixtures: Map<string, ResolvedStageFixture>;
  placings: { position: number; teamId: string | null }[];
}

/**
 * Resolves every slot. A group position is known when the group is complete and no
 * unresolved tie covers it; a winner or loser when that match has a result for the teams
 * now in it. Anything else stays unknown (null), never guessed. A group result counts in
 * the table only while it stands for the teams now in that fixture.
 */
export function resolveStructure(
  structure: CompetitionStructure,
  input: ResolutionInput,
): Resolution {
  const fixtures = generateStageFixtures(structure);
  const fixtureByCode = new Map(fixtures.map((f) => [f.code, f]));
  const groupSpecs = new Map(structure.stages.flatMap((s) => s.groups.map((g) => [g.code, g])));
  const groups = new Map<string, ResolvedGroup>();
  const resolved = new Map<string, ResolvedStageFixture>();
  const visiting = new Set<string>();

  const enter = (key: string) => {
    if (visiting.has(key)) throw new Error(`${key} depends on itself.`);
    visiting.add(key);
  };

  const slot = (source: SlotSource, drawTeam: string | null): string | null => {
    switch (source.kind) {
      case "draw":
        return drawTeam;
      case "team":
        return source.teamId;
      case "position": {
        const group = resolveGroup(source.group);
        if (!group.standings?.complete) return null;
        const row = group.standings.rows.find((r) => r.position === source.position && !r.tied);
        return row?.teamId ?? null;
      }
      case "winner":
        return resolveFixture(source.match).winnerTeamId;
      case "loser":
        return resolveFixture(source.match).loserTeamId;
    }
  };

  const side = (s: FixtureSide): string | null => {
    if (s.kind === "place") return resolveGroup(s.group).teamIds[s.place - 1] ?? null;
    return slot(s, null);
  };

  const resolveFixture = (code: string): ResolvedStageFixture => {
    const done = resolved.get(code);
    if (done) return done;
    const fixture = fixtureByCode.get(code);
    if (!fixture) throw new Error(`Unknown fixture: ${code}`);
    enter(code);
    const homeTeamId = side(fixture.home);
    const awayTeamId = side(fixture.away);
    const result = input.results.get(code) ?? null;
    const stands =
      result !== null &&
      homeTeamId !== null &&
      awayTeamId !== null &&
      result.homeTeamId === homeTeamId &&
      result.awayTeamId === awayTeamId;
    const winner = stands ? result.winner : null;
    const entry: ResolvedStageFixture = {
      code,
      homeTeamId,
      awayTeamId,
      winnerTeamId: winner === null ? null : winner === "home" ? homeTeamId : awayTeamId,
      loserTeamId: winner === null ? null : winner === "home" ? awayTeamId : homeTeamId,
      resultForOtherTeams: result !== null && !stands,
    };
    visiting.delete(code);
    resolved.set(code, entry);
    return entry;
  };

  const resolveGroup = (code: string): ResolvedGroup => {
    const done = groups.get(code);
    if (done) return done;
    const spec = groupSpecs.get(code);
    if (!spec) throw new Error(`Unknown group: ${code}`);
    enter(code);
    const drawn = input.draw[code] ?? [];
    const teamIds = spec.slots.map((s, i) => slot(s, drawn[i] ?? null));
    let standings: Standings | null = null;
    if (teamIds.every((t): t is string => t !== null)) {
      const own = fixtures.filter((f) => f.group === code);
      const table = own.map((f) => {
        const home = f.home.kind === "place" ? (teamIds[f.home.place - 1] ?? "") : "";
        const away = f.away.kind === "place" ? (teamIds[f.away.place - 1] ?? "") : "";
        const result = input.results.get(f.code);
        const stands = result?.homeTeamId === home && result.awayTeamId === away;
        return { homeTeamId: home, awayTeamId: away, result: stands ? result.score : null };
      });
      standings = computeStandings({
        teamIds,
        fixtures: table,
        rules: input.rules,
        decisions: input.decisions?.[code] ?? [],
      });
    }
    const entry: ResolvedGroup = { code, teamIds, standings };
    visiting.delete(code);
    groups.set(code, entry);
    return entry;
  };

  for (const code of groupSpecs.keys()) resolveGroup(code);
  for (const f of fixtures) resolveFixture(f.code);
  const placings = structure.placings.map((p) => ({
    position: p.position,
    teamId: slot(p.source, null),
  }));
  return { groups, fixtures: resolved, placings };
}

export interface StageSlotChange {
  code: string;
  side: "home" | "away";
  before: string | null;
  after: string | null;
}

/** The fixture sides that differ between two resolutions of the same structure. */
export function compareResolutions(
  before: Pick<Resolution, "fixtures">,
  after: Pick<Resolution, "fixtures">,
): StageSlotChange[] {
  const changes: StageSlotChange[] = [];
  for (const [code, b] of before.fixtures) {
    const a = after.fixtures.get(code);
    if (!a) throw new Error(`Fixture ${code} is missing after the change.`);
    if (b.homeTeamId !== a.homeTeamId) {
      changes.push({ code, side: "home", before: b.homeTeamId, after: a.homeTeamId });
    }
    if (b.awayTeamId !== a.awayTeamId) {
      changes.push({ code, side: "away", before: b.awayTeamId, after: a.awayTeamId });
    }
  }
  return changes;
}

export interface StageCascadeInput extends ResolutionInput {
  /** Fixtures kicked off with no result yet. */
  started: ReadonlySet<string>;
}

export interface StageCascadeOutcome {
  /** Fixtures whose result must be cleared because it was for teams no longer in them. */
  clearResults: string[];
  /** Kicked-off fixtures whose teams change, so their kick-off is undone. */
  undoKickOffs: string[];
  /** The competition once those are cleared. */
  resolution: Resolution;
}

/**
 * What a change does to later fixtures (decision 0008 §5, for every stage). `before` is
 * the competition as it stands; `after` has the change applied. A result that stood
 * before and no longer stands is cleared, and so on down the stages; a kicked-off match
 * whose teams change has its kick-off undone. Results that already did not stand before
 * are left alone.
 */
export function stageCascade(
  structure: CompetitionStructure,
  before: StageCascadeInput,
  after: StageCascadeInput,
): StageCascadeOutcome {
  const was = resolveStructure(structure, before);
  const results = new Map(after.results);
  const started = new Set(after.started);
  const clearResults: string[] = [];
  const undoKickOffs: string[] = [];
  for (;;) {
    const now = resolveStructure(structure, { ...after, results });
    let changed = false;
    for (const [code, a] of now.fixtures) {
      const b = was.fixtures.get(code);
      if (!b) continue;
      if (results.has(code) && a.resultForOtherTeams && !b.resultForOtherTeams) {
        results.delete(code);
        started.delete(code);
        clearResults.push(code);
        changed = true;
      } else if (
        started.has(code) &&
        !results.has(code) &&
        (b.homeTeamId !== a.homeTeamId || b.awayTeamId !== a.awayTeamId)
      ) {
        started.delete(code);
        undoKickOffs.push(code);
        changed = true;
      }
    }
    if (!changed) return { clearResults, undoKickOffs, resolution: now };
  }
}

// --- Templates (decision 0012 §5) -----------------------------------------------------

const pos = (group: string, position: number): SlotSource => ({
  kind: "position",
  group,
  position,
});
const won = (match: string): SlotSource => ({ kind: "winner", match });
const lost = (match: string): SlotSource => ({ kind: "loser", match });
const drawSlots = (n: number): SlotSource[] => Array.from({ length: n }, () => ({ kind: "draw" }));

const fromSide = (side: SideSource): SlotSource =>
  side.kind === "pool"
    ? pos(side.poolName, side.position)
    : side.kind === "winner"
      ? won(side.code)
      : lost(side.code);

/**
 * 16 teams in 4 pools of 4, then the Cup (top 8) and Plate (bottom 8), each with
 * quarter-finals, semi-finals, 5th–8th semis, a final and 3rd, 5th and 7th place matches
 * (decision 0008). Codes, labels and order match the fixed format it replaces.
 */
export function poolsCupPlateTemplate(
  seeding: SeedingMap = DEFAULT_SEEDING_MAP,
): CompetitionStructure {
  const ko = (code: string, label: string, home: SlotSource, away: SlotSource): MatchSpec => ({
    code,
    label,
    home,
    away,
    drawAllowed: false,
    section: code.startsWith("PLATE-") ? "Plate" : "Cup",
  });
  const brackets = [
    ["CUP", "Cup", seeding.cup],
    ["PLATE", "Plate", seeding.plate],
  ] as const;
  const round1: MatchSpec[] = [];
  const round2: MatchSpec[] = [];
  const round3: MatchSpec[] = [];
  for (const [b, name, pairs] of brackets) {
    const c = (s: string) => `${b}-${s}`;
    pairs.forEach(([home, away], i) => {
      round1.push(
        ko(
          c(`QF${i + 1}`),
          `${name} QF${i + 1}`,
          fromSide(parseSource(home)),
          fromSide(parseSource(away)),
        ),
      );
    });
    round2.push(
      ko(c("SF1"), `${name} SF1`, won(c("QF1")), won(c("QF2"))),
      ko(c("SF2"), `${name} SF2`, won(c("QF3")), won(c("QF4"))),
      ko(c("PSF1"), `${name} 5th–8th semi 1`, lost(c("QF1")), lost(c("QF2"))),
      ko(c("PSF2"), `${name} 5th–8th semi 2`, lost(c("QF3")), lost(c("QF4"))),
    );
    round3.push(
      ko(c("F"), `${name} final`, won(c("SF1")), won(c("SF2"))),
      ko(c("3RD"), `${name} 3rd place`, lost(c("SF1")), lost(c("SF2"))),
      ko(c("5TH"), `${name} 5th place`, won(c("PSF1")), won(c("PSF2"))),
      ko(c("7TH"), `${name} 7th place`, lost(c("PSF1")), lost(c("PSF2"))),
    );
  }
  const placings: Placing[] = brackets.flatMap(([b], i) =>
    ["F", "3RD", "5TH", "7TH"].flatMap((m, j) => [
      { position: i * 8 + j * 2 + 1, source: won(`${b}-${m}`) },
      { position: i * 8 + j * 2 + 2, source: lost(`${b}-${m}`) },
    ]),
  );
  return {
    stages: [
      {
        code: "POOLS",
        name: "Pools",
        groups: ["A", "B", "C", "D"].map((p) => ({
          code: p,
          name: `Pool ${p}`,
          size: 4,
          rounds: 1,
          slots: drawSlots(4),
        })),
        matches: [],
      },
      { code: "KO", name: "Cup and Plate", groups: [], matches: [...round1, ...round2, ...round3] },
    ],
    placings,
  };
}

/**
 * One group of `size` teams, single round robin, then 1st v 2nd in a final; 3rd onwards
 * keep their group places (decision 0011).
 */
export function groupFinalTemplate(size: number): CompetitionStructure {
  return {
    stages: [
      {
        code: "GROUP",
        name: "Group",
        groups: [{ code: "A", name: "Pool A", size, rounds: 1, slots: drawSlots(size) }],
        matches: [],
      },
      {
        code: "FINAL",
        name: "Final",
        groups: [],
        matches: [
          {
            code: "CUP-F",
            label: "Final",
            home: pos("A", 1),
            away: pos("A", 2),
            drawAllowed: false,
          },
        ],
      },
    ],
    placings: [
      { position: 1, source: won("CUP-F") },
      { position: 2, source: lost("CUP-F") },
      ...Array.from({ length: Math.max(0, size - 2) }, (_, i) => ({
        position: i + 3,
        source: pos("A", i + 3),
      })),
    ],
  };
}
