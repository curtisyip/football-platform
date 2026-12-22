import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_SCHEDULE_RULES,
  DEFAULT_SHOOT_OUT_RULES,
  generateStageFixtures,
  structureProblems,
  type CompetitionStructure,
} from "@football/engine";
import {
  competitionStructureSchema,
  tournamentRulesSchema,
  type AgeGroupFormatId,
  type Decider,
  type Side,
  type TournamentRulesValues,
} from "@football/schemas";
import { parseCsv, type CsvRow } from "./csv.js";

/**
 * The data load's input (C1, C7; decision 0010): a folder of CSV files in the format
 * documented in docs/data-load.md. Every row is checked before anything is written, and
 * each problem names its file and line.
 */

export interface TeamRow {
  line: number;
  ageGroup: string;
  /** The pool's name: a letter, or with a structure the code of a first-stage group. */
  pool: string;
  club: string;
  team: string;
  seed: number | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
}

export type MatchStage = "POOL" | "CUP" | "PLATE";

/**
 * With a structure: the group a row belongs to, or the fixtures it may be one of, by code
 * (decision 0012): a single match, a section of matches, or a whole stage. A stage or
 * section suits matches the organiser names alike ("Placing games").
 */
export type MatchTarget =
  | { kind: "group"; code: string; name: string }
  | { kind: "fixtures"; codes: string[]; name: string };

export interface MatchRow {
  line: number;
  ageGroup: string;
  stage: MatchStage;
  /** Set for an age group with a structure; `stage` is then only a broad hint. */
  target: MatchTarget | null;
  /** The organiser's own name for the match, if given, to identify it in the report. */
  label: string;
  home: string;
  away: string;
  /** The match day (YYYY-MM-DD) from the `date` column, if given (decision 0012 §7). */
  matchDay: string | null;
  result:
    | {
        kind: "score";
        homeGoals: number;
        awayGoals: number;
        decidedBy: Decider | null;
        homePenalties: number | null;
        awayPenalties: number | null;
      }
    | { kind: "forfeit"; forfeitedBy: Side }
    /** A scheduled match with no result yet: matched, nothing applied. */
    | null;
}

/** A pool or group's table, or "Final" for the final placings. */
export interface ReferenceRow {
  line: number;
  ageGroup: string;
  /** "Final", or the table's name as the report shows it ("Pool A", "Cup Group"). */
  table: string;
  /** The pool's name (a letter, or a group code); null for the final placings. */
  pool: string | null;
  position: number;
  team: string;
}

export interface LoadInput {
  teams: TeamRow[];
  matches: MatchRow[];
  reference: ReferenceRow[];
  rules: TournamentRulesValues | null;
  /** Age groups played to their own structure (structures.json; decision 0012), by name key. */
  structures: Map<string, CompetitionStructure>;
}

export class InputError extends Error {
  constructor(readonly problems: string[]) {
    super(`The input has ${problems.length} problem(s):\n  - ${problems.join("\n  - ")}`);
  }
}

/** Names compare without case or extra spaces: "Te Atatū  united" is "Te Atatū United". */
export function nameKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-NZ");
}

export function readInput(dir: string): LoadInput {
  const problems: string[] = [];
  const file = (name: string, required: boolean) => {
    const path = join(dir, name);
    if (!existsSync(path)) {
      if (required) problems.push(`${name} is missing from ${dir}.`);
      return null;
    }
    return parseCsv(readFileSync(path, "utf8"));
  };
  const teamsCsv = file("teams.csv", true);
  const matchesCsv = file("matches.csv", false);
  const referenceCsv = file("reference.csv", false);
  const structures = readStructures(dir, problems);

  const teams = teamsCsv ? readTeams(teamsCsv, structures, problems) : [];
  const matches = matchesCsv ? readMatches(matchesCsv, structures, problems) : [];
  const reference = referenceCsv ? readReference(referenceCsv, structures, problems) : [];
  checkTeams(teams, structures, problems);
  const ageGroups = new Set(teams.map((t) => nameKey(t.ageGroup)));
  for (const [key, structure] of structures) {
    if (!ageGroups.has(key)) {
      problems.push(`structures.json: ${structure.name} is not an age group in teams.csv.`);
    }
  }
  checkMatchTeams(teams, matches, reference, problems);

  let rules: TournamentRulesValues | null = null;
  const rulesPath = join(dir, "rules.json");
  if (existsSync(rulesPath)) {
    try {
      const raw: unknown = JSON.parse(readFileSync(rulesPath, "utf8"));
      // Rule files written before shoot-outs existed play draws in pools (decision 0011 §4).
      const withShootOuts =
        raw && typeof raw === "object" && !("shootOuts" in raw)
          ? { ...raw, shootOuts: { enabled: false, ...DEFAULT_SHOOT_OUT_RULES } }
          : raw;
      // Rule files written before scheduling take its defaults (decision 0014).
      const withSchedule =
        withShootOuts && typeof withShootOuts === "object" && !("schedule" in withShootOuts)
          ? { ...withShootOuts, schedule: DEFAULT_SCHEDULE_RULES }
          : withShootOuts;
      const parsed = tournamentRulesSchema.safeParse(withSchedule);
      if (parsed.success) rules = parsed.data;
      else problems.push(`rules.json: ${parsed.error.issues.map((i) => i.message).join(" ")}`);
    } catch (error) {
      problems.push(`rules.json is not valid JSON: ${(error as Error).message}`);
    }
  }

  if (problems.length > 0) throw new InputError(problems);
  return {
    teams,
    matches,
    reference,
    rules,
    structures: new Map([...structures].map(([k, v]) => [k, v.structure])),
  };
}

/** structures.json, read and checked: the age group's name, and its structure. */
type Structures = Map<string, { name: string; structure: CompetitionStructure }>;

/**
 * structures.json (optional): each age group's own stages, keyed by its name, in the shape
 * the organiser app saves (decision 0012 §6). Teams come from the draw, so a slot names a
 * group position or a match result, never a team.
 */
function readStructures(dir: string, problems: string[]): Structures {
  const structures: Structures = new Map();
  const path = join(dir, "structures.json");
  if (!existsSync(path)) return structures;
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    problems.push(`structures.json is not valid JSON: ${(error as Error).message}`);
    return structures;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    problems.push("structures.json: give an object of age group names to structures.");
    return structures;
  }
  for (const [name, value] of Object.entries(raw)) {
    const at = `structures.json, ${name}`;
    const parsed = competitionStructureSchema.safeParse(value);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
      problems.push(`${at}: ${issues.join(" ")}`);
      continue;
    }
    const structure = parsed.data as CompetitionStructure;
    const errors = structureProblems(structure);
    for (const g of structure.stages[0]?.groups ?? []) {
      if (g.slots.some((s) => s.kind !== "draw")) {
        errors.push(`${g.name} is in the first stage, so the draw fills every place in it.`);
      }
    }
    const slots = structure.stages.flatMap((s) => [
      ...s.groups.flatMap((g) => g.slots),
      ...s.matches.flatMap((m) => [m.home, m.away]),
    ]);
    if (slots.some((s) => s.kind === "team")) {
      errors.push("A slot names a team; use a group position or a match result instead.");
    }
    if (errors.length > 0) problems.push(...errors.map((e) => `${at}: ${e}`));
    else structures.set(nameKey(name), { name, structure });
  }
  return structures;
}

/** "Group A", "Pool a" or "a" all name the group coded A; so do its name and code as given. */
function groupKeys(text: string): string[] {
  const key = nameKey(text);
  return [key, key.replace(/^(pool|group)\s+/, "")];
}

/** The first-stage group a team row's pool names, by code or name. */
function drawGroup(structure: CompetitionStructure, text: string) {
  const keys = groupKeys(text);
  return (structure.stages[0]?.groups ?? []).find(
    (g) => keys.includes(nameKey(g.code)) || keys.includes(nameKey(g.name)),
  );
}

/** Any group of the structure, by code or name. */
function anyGroup(structure: CompetitionStructure, text: string) {
  const keys = groupKeys(text);
  return structure.stages
    .flatMap((s) => s.groups)
    .find((g) => keys.includes(nameKey(g.code)) || keys.includes(nameKey(g.name)));
}

/**
 * A row's group, single match, section or stage, by code, name or label, in that order.
 * A section is named by the matches that give it (`section`).
 */
function matchTarget(structure: CompetitionStructure, text: string): MatchTarget | null {
  const group = anyGroup(structure, text);
  if (group) return { kind: "group", code: group.code, name: group.name };
  const key = nameKey(text);
  const fixtures = generateStageFixtures(structure);
  const match = fixtures.find(
    (f) => f.group === null && (nameKey(f.code) === key || nameKey(f.label) === key),
  );
  if (match) return { kind: "fixtures", codes: [match.code], name: match.label };
  const section = fixtures.filter((f) => f.group === null && nameKey(f.section) === key);
  if (section.length > 0) {
    return {
      kind: "fixtures",
      codes: section.map((f) => f.code),
      name: section[0]?.section ?? text,
    };
  }
  const stage = structure.stages.find((s) => nameKey(s.code) === key || nameKey(s.name) === key);
  if (!stage) return null;
  const codes = fixtures.filter((f) => f.stage === stage.code).map((f) => f.code);
  return { kind: "fixtures", codes, name: stage.name };
}

type Csv = { header: string[]; rows: CsvRow[] };

function requireColumns(name: string, csv: Csv, columns: string[], problems: string[]): boolean {
  const missing = columns.filter((c) => !csv.header.includes(c));
  if (missing.length > 0) {
    problems.push(`${name}: missing column(s) ${missing.join(", ")}.`);
    return false;
  }
  return true;
}

function readTeams(csv: Csv, structures: Structures, problems: string[]): TeamRow[] {
  if (!requireColumns("teams.csv", csv, ["age_group", "pool", "club", "team"], problems)) return [];
  return csv.rows.flatMap((row) => {
    const v = row.values;
    const at = `teams.csv line ${row.line}`;
    const errors: string[] = [];
    for (const column of ["age_group", "pool", "club", "team"]) {
      if (!v[column]) errors.push(`${at}: ${column} is empty.`);
    }
    const structure = structures.get(nameKey(v.age_group ?? ""))?.structure;
    let pool = (v.pool ?? "").replace(/^pool\s+/i, "").toUpperCase();
    if (structure) {
      const group = drawGroup(structure, v.pool ?? "");
      if (group) pool = group.code;
      else if (v.pool) {
        const names = (structure.stages[0]?.groups ?? []).map((g) => g.name).join(", ");
        errors.push(`${at}: pool "${v.pool}" is not a first-stage group (${names}).`);
      }
    } else if (v.pool && !/^[A-D]$/.test(pool)) {
      errors.push(`${at}: pool "${v.pool}" is not A to D.`);
    }
    const seed = v.seed ? Number(v.seed) : null;
    if (seed !== null && (!Number.isInteger(seed) || seed < 1)) {
      errors.push(`${at}: seed "${v.seed}" is not a whole number from 1.`);
    }
    problems.push(...errors);
    if (errors.length > 0) return [];
    return [
      {
        line: row.line,
        ageGroup: v.age_group ?? "",
        pool,
        club: v.club ?? "",
        team: v.team ?? "",
        seed,
        contactName: v.contact_name || null,
        contactEmail: v.contact_email || null,
        contactPhone: v.contact_phone || null,
      },
    ];
  });
}

function goals(value: string | undefined, at: string, column: string, errors: string[]) {
  if (!value) return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) {
    errors.push(`${at}: ${column} "${value}" is not a whole number from 0.`);
    return null;
  }
  return n;
}

const DECIDERS: Record<string, Decider> = {
  normal: "NORMAL",
  "normal time": "NORMAL",
  et: "EXTRA_TIME",
  "extra time": "EXTRA_TIME",
  aet: "EXTRA_TIME",
  penalties: "PENALTIES",
  pens: "PENALTIES",
};

function readMatches(csv: Csv, structures: Structures, problems: string[]): MatchRow[] {
  const required = ["age_group", "stage", "home", "away"];
  if (!requireColumns("matches.csv", csv, required, problems)) return [];
  return csv.rows.flatMap((row): MatchRow[] => {
    const v = row.values;
    const at = `matches.csv line ${row.line}`;
    const errors: string[] = [];
    for (const column of required) if (!v[column]) errors.push(`${at}: ${column} is empty.`);
    const stageText = (v.stage ?? "").toLowerCase();
    const structure = structures.get(nameKey(v.age_group ?? ""))?.structure;
    // With a structure, the stage column names the row's group or single match (decision 0012).
    const target = structure && v.stage ? matchTarget(structure, v.stage) : null;
    // "final" is the one knockout of one group then a final (decision 0011), held as the Cup.
    const stage: MatchStage | null = target
      ? target.kind === "group"
        ? "POOL"
        : target.codes.every((c) => c.startsWith("PLATE-"))
          ? "PLATE"
          : "CUP"
      : structure
        ? null
        : stageText.startsWith("pool")
          ? "POOL"
          : stageText.startsWith("cup") || stageText === "final"
            ? "CUP"
            : stageText.startsWith("plate")
              ? "PLATE"
              : null;
    if (v.stage && !stage) {
      errors.push(
        structure
          ? `${at}: stage "${v.stage}" is not a group, match or stage of ${v.age_group}'s structure.`
          : `${at}: stage "${v.stage}" is not pool, cup, plate or final.`,
      );
    }

    let result: MatchRow["result"] = null;
    const forfeit = (v.forfeit ?? "").toLowerCase();
    if (forfeit) {
      if (forfeit !== "home" && forfeit !== "away") {
        errors.push(`${at}: forfeit "${v.forfeit}" is not home or away.`);
      } else {
        result = { kind: "forfeit", forfeitedBy: forfeit === "home" ? "HOME" : "AWAY" };
      }
    } else if (v.home_goals || v.away_goals) {
      const homeGoals = goals(v.home_goals, at, "home_goals", errors);
      const awayGoals = goals(v.away_goals, at, "away_goals", errors);
      if (homeGoals === null || awayGoals === null) {
        if (errors.length === 0) errors.push(`${at}: give both home_goals and away_goals.`);
      }
      const deciderText = (v.decided_by ?? "").toLowerCase();
      // A shoot-out score with no decided_by means the match went to penalties.
      const shootOut = Boolean(v.home_penalties || v.away_penalties);
      const decidedBy = deciderText
        ? (DECIDERS[deciderText] ?? null)
        : shootOut
          ? "PENALTIES"
          : null;
      if (deciderText && !decidedBy) {
        errors.push(`${at}: decided_by "${v.decided_by}" is not normal, extra time or penalties.`);
      }
      const homePenalties = goals(v.home_penalties, at, "home_penalties", errors);
      const awayPenalties = goals(v.away_penalties, at, "away_penalties", errors);
      // A pool match may go to a shoot-out (decision 0011 §4), but never to extra time.
      if (stage === "POOL" && decidedBy === "EXTRA_TIME") {
        errors.push(`${at}: pool matches have no extra time.`);
      }
      if (homeGoals !== null && awayGoals !== null) {
        result = { kind: "score", homeGoals, awayGoals, decidedBy, homePenalties, awayPenalties };
      }
    }
    const matchDay = v.date || null;
    if (matchDay && !isDate(matchDay)) {
      errors.push(`${at}: date "${v.date}" is not a date written YYYY-MM-DD.`);
    }
    problems.push(...errors);
    if (errors.length > 0 || !stage) return [];
    return [
      {
        line: row.line,
        ageGroup: v.age_group ?? "",
        stage,
        target,
        matchDay,
        label: v.label || v.match || "",
        home: v.home ?? "",
        away: v.away ?? "",
        result,
      },
    ];
  });
}

/** A real calendar date written YYYY-MM-DD. */
function isDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
}

function readReference(csv: Csv, structures: Structures, problems: string[]): ReferenceRow[] {
  const required = ["age_group", "table", "position", "team"];
  if (!requireColumns("reference.csv", csv, required, problems)) return [];
  return csv.rows.flatMap((row) => {
    const v = row.values;
    const at = `reference.csv line ${row.line}`;
    const errors: string[] = [];
    for (const column of required) if (!v[column]) errors.push(`${at}: ${column} is empty.`);
    const position = Number(v.position);
    if (v.position && (!Number.isInteger(position) || position < 1)) {
      errors.push(`${at}: position "${v.position}" is not a whole number from 1.`);
    }
    const tableText = v.table ?? "";
    const structure = structures.get(nameKey(v.age_group ?? ""))?.structure;
    const letter = tableText.replace(/^pool\s+/i, "").toUpperCase();
    const group = structure && !/^final/i.test(tableText) ? anyGroup(structure, tableText) : null;
    const [table, pool] = /^final/i.test(tableText)
      ? ["Final", null]
      : structure
        ? group
          ? [group.name, group.code]
          : ["", null]
        : /^[A-D]$/.test(letter)
          ? [`Pool ${letter}`, letter]
          : ["", null];
    if (tableText && !table) {
      errors.push(
        structure
          ? `${at}: table "${tableText}" is not a group of ${v.age_group}'s structure, or Final.`
          : `${at}: table "${tableText}" is not Pool A to D or Final.`,
      );
    }
    problems.push(...errors);
    if (errors.length > 0) return [];
    return [
      { line: row.line, ageGroup: v.age_group ?? "", table, pool, position, team: v.team ?? "" },
    ];
  });
}

/**
 * The age group's format (decision 0011): one group then a final when every team is in
 * Pool A, otherwise four pools of 4 then the Cup and Plate.
 */
export function formatFor(teams: readonly TeamRow[], ageGroup: string): AgeGroupFormatId {
  const rows = teams.filter((t) => nameKey(t.ageGroup) === nameKey(ageGroup));
  return rows.length > 0 && rows.every((t) => t.pool === "A")
    ? "GROUP_ROUND_ROBIN_FINAL"
    : "POOLS_4X4_CUP8_PLATE8";
}

/**
 * Each age group fits its format: 16 teams in 4 pools of 4, or 3 to 16 in one group; or,
 * with a structure, each first-stage group's size.
 */
function checkTeams(teams: TeamRow[], structures: Structures, problems: string[]): void {
  const byAgeGroup = new Map<string, TeamRow[]>();
  for (const t of teams) {
    const key = nameKey(t.ageGroup);
    byAgeGroup.set(key, [...(byAgeGroup.get(key) ?? []), t]);
  }
  for (const rows of byAgeGroup.values()) {
    const name = rows[0]?.ageGroup;
    const seen = new Map<string, number>();
    for (const t of rows) {
      const earlier = seen.get(nameKey(t.team));
      if (earlier) {
        problems.push(`teams.csv line ${t.line}: ${t.team} is already on line ${earlier}.`);
      }
      seen.set(nameKey(t.team), t.line);
    }
    const structure = structures.get(nameKey(name ?? ""))?.structure;
    if (structure) {
      for (const g of structure.stages[0]?.groups ?? []) {
        const count = rows.filter((t) => t.pool === g.code).length;
        if (count !== g.size) {
          problems.push(`${name} ${g.name} has ${count} teams; its structure needs ${g.size}.`);
        }
      }
      continue;
    }
    if (formatFor(rows, name ?? "") === "GROUP_ROUND_ROBIN_FINAL") {
      if (rows.length < 3 || rows.length > 16) {
        problems.push(`${name} has ${rows.length} teams in one group; it needs 3 to 16.`);
      }
      continue;
    }
    if (rows.length !== 16) problems.push(`${name} has ${rows.length} teams; the format needs 16.`);
    for (const pool of ["A", "B", "C", "D"]) {
      const count = rows.filter((t) => t.pool === pool).length;
      if (count !== 4) problems.push(`${name} Pool ${pool} has ${count} teams; it needs 4.`);
    }
  }
}

function checkMatchTeams(
  teams: TeamRow[],
  matches: MatchRow[],
  reference: ReferenceRow[],
  problems: string[],
): void {
  const known = new Set(teams.map((t) => `${nameKey(t.ageGroup)}|${nameKey(t.team)}`));
  const ageGroups = new Set(teams.map((t) => nameKey(t.ageGroup)));
  const check = (file: string, line: number, ageGroup: string, team: string) => {
    if (!ageGroups.has(nameKey(ageGroup))) {
      problems.push(`${file} line ${line}: age group ${ageGroup} is not in teams.csv.`);
    } else if (!known.has(`${nameKey(ageGroup)}|${nameKey(team)}`)) {
      problems.push(`${file} line ${line}: ${team} is not a ${ageGroup} team in teams.csv.`);
    }
  };
  for (const m of matches) {
    check("matches.csv", m.line, m.ageGroup, m.home);
    check("matches.csv", m.line, m.ageGroup, m.away);
    if (nameKey(m.home) === nameKey(m.away)) {
      problems.push(`matches.csv line ${m.line}: ${m.home} cannot play itself.`);
    }
  }
  for (const r of reference) check("reference.csv", r.line, r.ageGroup, r.team);
}
