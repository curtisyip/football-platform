import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_SHOOT_OUT_RULES } from "@football/engine";
import {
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
  pool: string;
  club: string;
  team: string;
  seed: number | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
}

export type MatchStage = "POOL" | "CUP" | "PLATE";

export interface MatchRow {
  line: number;
  ageGroup: string;
  stage: MatchStage;
  /** The organiser's own name for the match, if given, to identify it in the report. */
  label: string;
  home: string;
  away: string;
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

/** "Pool A" to "Pool D", or "Final" for the final placings. */
export interface ReferenceRow {
  line: number;
  ageGroup: string;
  table: string;
  position: number;
  team: string;
}

export interface LoadInput {
  teams: TeamRow[];
  matches: MatchRow[];
  reference: ReferenceRow[];
  rules: TournamentRulesValues | null;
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

  const teams = teamsCsv ? readTeams(teamsCsv, problems) : [];
  const matches = matchesCsv ? readMatches(matchesCsv, problems) : [];
  const reference = referenceCsv ? readReference(referenceCsv, problems) : [];
  checkTeams(teams, problems);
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
      const parsed = tournamentRulesSchema.safeParse(withShootOuts);
      if (parsed.success) rules = parsed.data;
      else problems.push(`rules.json: ${parsed.error.issues.map((i) => i.message).join(" ")}`);
    } catch (error) {
      problems.push(`rules.json is not valid JSON: ${(error as Error).message}`);
    }
  }

  if (problems.length > 0) throw new InputError(problems);
  return { teams, matches, reference, rules };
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

function readTeams(csv: Csv, problems: string[]): TeamRow[] {
  if (!requireColumns("teams.csv", csv, ["age_group", "pool", "club", "team"], problems)) return [];
  return csv.rows.flatMap((row) => {
    const v = row.values;
    const at = `teams.csv line ${row.line}`;
    const errors: string[] = [];
    for (const column of ["age_group", "pool", "club", "team"]) {
      if (!v[column]) errors.push(`${at}: ${column} is empty.`);
    }
    const pool = (v.pool ?? "").replace(/^pool\s+/i, "").toUpperCase();
    if (v.pool && !/^[A-D]$/.test(pool)) errors.push(`${at}: pool "${v.pool}" is not A to D.`);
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

function readMatches(csv: Csv, problems: string[]): MatchRow[] {
  const required = ["age_group", "stage", "home", "away"];
  if (!requireColumns("matches.csv", csv, required, problems)) return [];
  return csv.rows.flatMap((row): MatchRow[] => {
    const v = row.values;
    const at = `matches.csv line ${row.line}`;
    const errors: string[] = [];
    for (const column of required) if (!v[column]) errors.push(`${at}: ${column} is empty.`);
    const stageText = (v.stage ?? "").toLowerCase();
    // "final" and "placing" are the knockouts of the one-group formats (decision 0011), held
    // as the Cup.
    const stage: MatchStage | null = stageText.startsWith("pool")
      ? "POOL"
      : stageText.startsWith("cup") || stageText === "final" || stageText.startsWith("placing")
        ? "CUP"
        : stageText.startsWith("plate")
          ? "PLATE"
          : null;
    if (v.stage && !stage)
      errors.push(`${at}: stage "${v.stage}" is not pool, cup, plate, final or placing.`);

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
    problems.push(...errors);
    if (errors.length > 0 || !stage) return [];
    return [
      {
        line: row.line,
        ageGroup: v.age_group ?? "",
        stage,
        label: v.label || v.match || "",
        home: v.home ?? "",
        away: v.away ?? "",
        result,
      },
    ];
  });
}

function readReference(csv: Csv, problems: string[]): ReferenceRow[] {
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
    const pool = tableText.replace(/^pool\s+/i, "").toUpperCase();
    const table = /^final/i.test(tableText) ? "Final" : /^[A-D]$/.test(pool) ? `Pool ${pool}` : "";
    if (tableText && !table)
      errors.push(`${at}: table "${tableText}" is not Pool A to D or Final.`);
    problems.push(...errors);
    if (errors.length > 0) return [];
    return [{ line: row.line, ageGroup: v.age_group ?? "", table, position, team: v.team ?? "" }];
  });
}

/** True when every team of the age group is in Pool A: one of the one-group formats. */
function isOneGroup(teams: readonly TeamRow[]): boolean {
  return teams.length > 0 && teams.every((t) => t.pool === "A");
}

/**
 * The age group's format (decision 0011). Every team in Pool A is one group: then placing
 * matches when it has more than one knockout row or a "placing" row, otherwise a final.
 * Anything else is four pools of 4, then the Cup and Plate.
 */
export function formatFor(
  teams: readonly TeamRow[],
  matches: readonly Pick<MatchRow, "ageGroup" | "stage" | "label">[],
  ageGroup: string,
): AgeGroupFormatId {
  const key = nameKey(ageGroup);
  if (!isOneGroup(teams.filter((t) => nameKey(t.ageGroup) === key))) return "POOLS_4X4_CUP8_PLATE8";
  const knockouts = matches.filter((m) => nameKey(m.ageGroup) === key && m.stage !== "POOL");
  return knockouts.length > 1 ? "GROUP_ROUND_ROBIN_PLACINGS" : "GROUP_ROUND_ROBIN_FINAL";
}

/** Each age group fits its format: 16 teams in 4 pools of 4, or 3 to 16 in one group. */
function checkTeams(teams: TeamRow[], problems: string[]): void {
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
    if (isOneGroup(rows)) {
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
