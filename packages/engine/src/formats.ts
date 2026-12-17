/**
 * Age group formats (B2; domain model principle 4: format is data, the generator is code).
 * The MVP builds and verifies only the 16-team format. Another format is a new entry here
 * plus a new generator, not a model change.
 */
export interface AgeGroupFormat {
  id: string;
  /** Plain description for organisers. */
  label: string;
  teamCount: number;
  poolNames: readonly string[];
  poolSize: number;
}

export const POOLS_4X4_CUP8_PLATE8: AgeGroupFormat = {
  id: "POOLS_4X4_CUP8_PLATE8",
  label: "16 teams: 4 pools of 4, then Cup (top 8) and Plate (bottom 8)",
  teamCount: 16,
  poolNames: ["A", "B", "C", "D"],
  poolSize: 4,
};

export const FORMATS: Readonly<Record<string, AgeGroupFormat>> = {
  [POOLS_4X4_CUP8_PLATE8.id]: POOLS_4X4_CUP8_PLATE8,
};

export function getFormat(id: string): AgeGroupFormat {
  const format = FORMATS[id];
  if (!format) throw new Error(`Unknown age group format: ${id}`);
  return format;
}
