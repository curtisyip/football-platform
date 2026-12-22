import {
  describeSlot,
  formatSource,
  generateStageFixtures,
  getFormat,
  groupFinalTemplate,
  poolsCupPlateTemplate,
  structureProblems,
  type CompetitionStructure,
  type SideSource,
  type SlotSource,
  type StageFixture,
} from "@football/engine";
import { competitionStructureSchema, type PairingPreview } from "@football/schemas";
import { pairs } from "../common/seeding.js";
import type { Prisma } from "../generated/prisma/client.js";

/**
 * An age group's structure (decision 0012): built from its format when the draw is
 * locked, stored with it, and turned into fixture rows.
 */

/** The structure a format gives, with the tournament's seeding map and the pools' sizes. */
export function templateStructure(
  formatId: string,
  tournament: { cupSeeding: string[]; plateSeeding: string[] },
  poolSizes: ReadonlyMap<string, number>,
): CompetitionStructure {
  const format = getFormat(formatId);
  if (format.kind === "group-final") {
    return groupFinalTemplate(poolSizes.get(format.poolNames[0] ?? "A") ?? 0);
  }
  return poolsCupPlateTemplate({
    cup: pairs(tournament.cupSeeding),
    plate: pairs(tournament.plateSeeding),
  });
}

/** The stored structure, checked; throws if it was stored broken. */
export function readStructure(json: Prisma.JsonValue): CompetitionStructure {
  const structure = competitionStructureSchema.parse(json);
  const problems = structureProblems(structure);
  if (problems.length > 0) throw new Error(`Stored structure is broken: ${problems.join(" ")}`);
  return structure;
}

/**
 * The structure of a draw locked before structures were stored: the format's template,
 * with the seeding map its stored quarter-finals were made with.
 */
export function legacyStructure(
  formatId: string,
  poolSizes: ReadonlyMap<string, number>,
  matches: readonly { code: string; homeSource: string | null; awaySource: string | null }[],
): CompetitionStructure {
  const side = (code: string, which: "homeSource" | "awaySource") =>
    matches.find((m) => m.code === code)?.[which] ?? "";
  const seeding = (bracket: string) =>
    [1, 2, 3, 4].flatMap((i) => [
      side(`${bracket}-QF${i}`, "homeSource"),
      side(`${bracket}-QF${i}`, "awaySource"),
    ]);
  return templateStructure(
    formatId,
    { cupSeeding: seeding("CUP"), plateSeeding: seeding("PLATE") },
    poolSizes,
  );
}

/**
 * The structure an age group's state is resolved with: the stored one (set at lock, or by
 * the organiser before it), or for a draw locked before structures were stored, the one
 * its fixtures were made with. Null for a format's age group before lock.
 */
export function structureOf(row: {
  format: string;
  structure: Prisma.JsonValue | null;
  drawLockedAt: Date | null;
  poolSizes: ReadonlyMap<string, number>;
  matches: readonly { code: string; homeSource: string | null; awaySource: string | null }[];
}): CompetitionStructure | null {
  if (row.structure !== null) return readStructure(row.structure);
  if (row.drawLockedAt === null) return null;
  return legacyStructure(row.format, row.poolSizes, row.matches);
}

/** A source in the compact text of matches made before stages, where it fits ("A1"). */
function sourceText(source: SlotSource): string | null {
  let side: SideSource;
  if (source.kind === "position") {
    if (!/^[A-Z]$/.test(source.group) || source.position > 9) return null;
    side = { kind: "pool", poolName: source.group, position: source.position };
  } else if (source.kind === "winner" || source.kind === "loser") {
    side = { kind: source.kind, code: source.match };
  } else {
    return null;
  }
  return formatSource(side);
}

export interface DrawGroup {
  poolId: string;
  /** The group's code in the structure: the pool's name. */
  name: string;
  /** Teams in draw order. */
  teamIds: readonly string[];
}

/**
 * The fixture rows of a structure. Group fixtures carry their pool and, for groups filled
 * by the draw, their teams; matches carry their sources' compact text where it fits.
 */
export function fixtureRows(
  ageGroupId: string,
  structure: CompetitionStructure,
  groups: readonly DrawGroup[],
  fixtures: readonly StageFixture[] = generateStageFixtures(structure),
) {
  const byName = new Map(groups.map((g) => [g.name, g]));
  return fixtures.map((f) => {
    if (f.group !== null) {
      const group = byName.get(f.group);
      if (!group) throw new Error(`No pool for group ${f.group}.`);
      const team = (side: StageFixture["home"]) =>
        side.kind === "place" ? (group.teamIds[side.place - 1] ?? null) : null;
      return {
        ageGroupId,
        stage: "POOL" as const,
        poolId: group.poolId,
        code: f.code,
        round: f.round,
        sequence: f.sequence,
        label: f.label,
        homeTeamId: team(f.home),
        awayTeamId: team(f.away),
        homeSource: null,
        awaySource: null,
      };
    }
    const home = f.home.kind === "place" ? null : sourceText(f.home);
    const away = f.away.kind === "place" ? null : sourceText(f.away);
    const both = home !== null && away !== null;
    return {
      ageGroupId,
      stage: f.code.startsWith("PLATE-") ? ("PLATE" as const) : ("CUP" as const),
      poolId: null,
      code: f.code,
      round: f.round,
      sequence: f.sequence,
      label: f.label,
      homeTeamId: f.home.kind === "team" ? f.home.teamId : null,
      awayTeamId: f.away.kind === "team" ? f.away.teamId : null,
      homeSource: both ? home : null,
      awaySource: both ? away : null,
    };
  });
}

/** Every fixture for the lock preview, sides as team names or in words ("1st in Pool A"). */
export function describeFixtures(
  structure: CompetitionStructure,
  groups: readonly DrawGroup[],
  names: ReadonlyMap<string, string>,
): PairingPreview[] {
  const byName = new Map(groups.map((g) => [g.name, g]));
  return generateStageFixtures(structure).map((f) => {
    const side = (s: StageFixture["home"]) => {
      if (s.kind === "team") return names.get(s.teamId) ?? "?";
      if (s.kind !== "place") return describeSlot(s, structure);
      const id = byName.get(s.group)?.teamIds[s.place - 1];
      return id ? (names.get(id) ?? "?") : `Place ${s.place} in ${s.group}`;
    };
    return { label: f.label, home: side(f.home), away: side(f.away) };
  });
}
