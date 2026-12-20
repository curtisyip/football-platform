import {
  describeSource,
  formatSource,
  generateBracketFixtures,
  getFormat,
  type BracketFixtureTemplate,
} from "@football/engine";
import type { PairingPreview } from "@football/schemas";
import { pairs } from "../common/seeding.js";

/**
 * The knockout fixtures created with the pool fixtures when a draw is locked (E2;
 * decisions 0008 §1, §2 and 0011): the Cup and Plate, or a one-group format's final or
 * placing matches, which depend on the group's size. The tournament's seeding map is copied into the sides, so a
 * later change to the map applies to draws locked after it.
 */
export function bracketTemplates(
  formatId: string,
  tournament: { cupSeeding: string[]; plateSeeding: string[] },
  firstSequence: number,
  groupSize = 0,
): BracketFixtureTemplate[] {
  return generateBracketFixtures(
    getFormat(formatId),
    { cup: pairs(tournament.cupSeeding), plate: pairs(tournament.plateSeeding) },
    firstSequence,
    groupSize,
  );
}

export function bracketRow(ageGroupId: string, f: BracketFixtureTemplate) {
  return {
    ageGroupId,
    stage: f.bracket,
    code: f.code,
    round: f.round,
    sequence: f.sequence,
    label: f.label,
    homeSource: formatSource(f.home),
    awaySource: formatSource(f.away),
  };
}

/** Bracket fixtures for the lock preview, sides in words ("1st in Pool A"). */
export function describeBracket(templates: readonly BracketFixtureTemplate[]): PairingPreview[] {
  const labels = new Map(templates.map((t) => [t.code, t.label]));
  const labelOf = (code: string) => labels.get(code) ?? code;
  return templates.map((t) => ({
    label: t.label,
    home: describeSource(t.home, labelOf),
    away: describeSource(t.away, labelOf),
  }));
}
