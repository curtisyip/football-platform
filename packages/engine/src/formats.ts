/**
 * Age group formats (B2; domain model principle 4: format is data, the generator is code).
 * Two formats are built and verified (decision 0011). Another format is a new entry here
 * plus a new generator, not a model change.
 */
import type { BracketName } from "./brackets.js";

export type FormatKind = "pools-cup-plate" | "group-final";

export interface AgeGroupFormat {
  id: string;
  kind: FormatKind;
  /** Plain description for organisers. */
  label: string;
  poolNames: readonly string[];
  /** How many teams each pool must hold before the draw can be locked. */
  poolSize: { min: number; max: number };
  /** The knockout brackets the format has, and the names they are shown under. */
  bracketNames: Partial<Record<BracketName, string>>;
}

export const POOLS_4X4_CUP8_PLATE8: AgeGroupFormat = {
  id: "POOLS_4X4_CUP8_PLATE8",
  kind: "pools-cup-plate",
  label: "16 teams: 4 pools of 4, then Cup (top 8) and Plate (bottom 8)",
  poolNames: ["A", "B", "C", "D"],
  poolSize: { min: 4, max: 4 },
  bracketNames: { CUP: "Cup", PLATE: "Plate" },
};

/** The 2026 Elite Cup's format (decision 0011): one group, then 1st v 2nd in a final. */
export const GROUP_ROUND_ROBIN_FINAL: AgeGroupFormat = {
  id: "GROUP_ROUND_ROBIN_FINAL",
  kind: "group-final",
  label: "One group of 3 to 16: everyone plays everyone once, then a final (1st v 2nd)",
  poolNames: ["A"],
  poolSize: { min: 3, max: 16 },
  bracketNames: { CUP: "Final" },
};

export const FORMATS: Readonly<Record<string, AgeGroupFormat>> = {
  [POOLS_4X4_CUP8_PLATE8.id]: POOLS_4X4_CUP8_PLATE8,
  [GROUP_ROUND_ROBIN_FINAL.id]: GROUP_ROUND_ROBIN_FINAL,
};

export function getFormat(id: string): AgeGroupFormat {
  const format = FORMATS[id];
  if (!format) throw new Error(`Unknown age group format: ${id}`);
  return format;
}

/** "4" for a fixed pool size, "3 to 16" for a range. */
export function describePoolSize(format: AgeGroupFormat): string {
  const { min, max } = format.poolSize;
  return min === max ? String(min) : `${min} to ${max}`;
}
