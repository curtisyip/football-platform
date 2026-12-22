import {
  describeSlot,
  ordinal,
  structureProblems,
  type CompetitionStructure,
  type SlotSource,
} from "@football/engine";
import type { CompetitionStructureInput } from "@football/schemas";

/**
 * The stage builder's working copy (B2; decision 0012 §6): a structure whose places may
 * not be chosen yet. Codes are made here, never typed, so they are always valid and
 * unique; the organiser edits names.
 */
export interface DraftGroup {
  code: string;
  name: string;
  size: number;
  rounds: number;
  /** Null: not chosen yet. The first stage's groups are always filled by the draw. */
  slots: (SlotSource | null)[];
}
export interface DraftMatch {
  code: string;
  label: string;
  section: string;
  home: SlotSource | null;
  away: SlotSource | null;
  drawAllowed: boolean;
}
export interface DraftStage {
  code: string;
  name: string;
  groups: DraftGroup[];
  matches: DraftMatch[];
}
export interface Draft {
  stages: DraftStage[];
  placings: { position: number; source: SlotSource | null }[];
}

export function toDraft(structure: CompetitionStructure): Draft {
  return {
    stages: structure.stages.map((s) => ({
      code: s.code,
      name: s.name,
      groups: s.groups.map((g) => ({ ...g, slots: [...g.slots] })),
      matches: s.matches.map((m) => ({
        code: m.code,
        label: m.label,
        section: m.section ?? "",
        home: m.home,
        away: m.away,
        drawAllowed: m.drawAllowed,
      })),
    })),
    placings: structure.placings.map((p) => ({ position: p.position, source: p.source })),
  };
}

/** The structure to save, or what still has to be chosen or fixed, in plain words. */
export function fromDraft(draft: Draft): {
  structure: CompetitionStructureInput;
  problems: string[];
} {
  const missing: string[] = [];
  const stages = draft.stages.map((s, i) => ({
    code: s.code,
    name: s.name.trim(),
    groups: s.groups.map((g) => {
      const slots = Array.from({ length: g.size }, (_, n): SlotSource => {
        if (i === 0) return { kind: "draw" };
        const slot = g.slots[n];
        if (!slot) missing.push(`Choose who fills place ${n + 1} in ${g.name || "a group"}.`);
        return slot ?? { kind: "draw" };
      });
      return { code: g.code, name: g.name.trim(), size: g.size, rounds: g.rounds, slots };
    }),
    matches: s.matches.map((m) => {
      if (!m.home || !m.away) missing.push(`Choose both sides of ${m.label || "a match"}.`);
      return {
        code: m.code,
        label: m.label.trim(),
        home: m.home ?? { kind: "draw" as const },
        away: m.away ?? { kind: "draw" as const },
        drawAllowed: m.drawAllowed,
        ...(m.section.trim() ? { section: m.section.trim() } : {}),
      };
    }),
  }));
  const placings = draft.placings.flatMap((p) => {
    if (!p.source) {
      missing.push(`Choose who finishes ${ordinal(p.position)}.`);
      return [];
    }
    return [{ position: p.position, source: p.source }];
  });
  const blank = [
    ...stages.filter((s) => !s.name).map(() => "Every stage needs a name."),
    ...stages.flatMap((s) =>
      s.groups.filter((g) => !g.name).map(() => "Every group needs a name."),
    ),
    ...stages.flatMap((s) =>
      s.matches.filter((m) => !m.label).map(() => "Every match needs a name."),
    ),
  ];
  const structure = { stages, placings };
  const problems = [...new Set([...blank, ...missing])];
  // The engine's checks only make sense once every place has been chosen.
  return { structure, problems: problems.length ? problems : structureProblems(structure) };
}

/** A code not yet used in the draft: "A", "B", … for groups; "M1", … for matches. */
export function nextCode(draft: Draft, kind: "stage" | "group" | "match"): string {
  const used = new Set(
    draft.stages.flatMap((s) => [
      s.code,
      ...s.groups.map((g) => g.code),
      ...s.matches.map((m) => m.code),
    ]),
  );
  if (kind === "group") {
    for (let i = 0; i < 26; i++) {
      const code = String.fromCharCode(65 + i);
      if (!used.has(code)) return code;
    }
  }
  const prefix = kind === "stage" ? "S" : kind === "match" ? "M" : "G";
  for (let n = 1; ; n++) if (!used.has(`${prefix}${n}`)) return `${prefix}${n}`;
}

export interface SourceOption {
  value: string;
  label: string;
  source: SlotSource;
}

/**
 * What a place can be filled by: positions in earlier stages' groups, and winners and
 * losers of earlier matches. A match may also take its own stage's groups and the matches
 * before it. `stage` past the last stage gives everything (for final placings).
 */
export function sourceOptions(
  draft: Draft,
  stage: number,
  matchIndex: number | null,
): SourceOption[] {
  const structure = { stages: draft.stages, placings: [] } as unknown as CompetitionStructure;
  const options: SourceOption[] = [];
  draft.stages.forEach((s, i) => {
    const sameStage = i === stage;
    if (i > stage) return;
    if (!sameStage || matchIndex !== null) {
      for (const g of s.groups) {
        for (let p = 1; p <= g.size; p++) {
          const source: SlotSource = { kind: "position", group: g.code, position: p };
          options.push({
            value: encodeSource(source),
            label: describeSlot(source, structure),
            source,
          });
        }
      }
    }
    s.matches.forEach((m, n) => {
      if (sameStage && (matchIndex === null || n >= matchIndex)) return;
      for (const kind of ["winner", "loser"] as const) {
        const source: SlotSource = { kind, match: m.code };
        options.push({
          value: encodeSource(source),
          label: describeSlot(source, structure),
          source,
        });
      }
    });
  });
  return options;
}

export function encodeSource(source: SlotSource | null): string {
  if (!source) return "";
  switch (source.kind) {
    case "draw":
      return "draw";
    case "team":
      return `team:${source.teamId}`;
    case "position":
      return `position:${source.group}:${source.position}`;
    case "winner":
    case "loser":
      return `${source.kind}:${source.match}`;
  }
}

/** Games each team plays in a group: once against every other team per round robin. */
export const gamesPerTeam = (g: { size: number; rounds: number }) => (g.size - 1) * g.rounds;

interface StructuredAgeGroup {
  structure: CompetitionStructure;
  customStructure: boolean;
  pools: readonly { id: string; name: string }[];
}

/** A pool's name as shown: its group's ("Pool A", "Group A", "Cup group"). */
export function groupLabel(ageGroup: StructuredAgeGroup, poolId: string | null): string {
  const pool = ageGroup.pools.find((p) => p.id === poolId);
  if (!pool) return "?";
  const group = ageGroup.structure.stages
    .flatMap((s) => s.groups)
    .find((g) => g.code === pool.name);
  return group?.name ?? `Pool ${pool.name}`;
}

/**
 * The pools the draw fills, in order: the first stage's groups. With the organiser's own
 * structure each holds exactly its size; a format's pools hold what the format allows.
 */
export function drawPools(ageGroup: StructuredAgeGroup) {
  const groups = ageGroup.structure.stages[0]?.groups ?? [];
  return ageGroup.pools.flatMap((pool) => {
    const group = groups.find((g) => g.code === pool.name);
    if (!group) return [];
    return [{ ...pool, label: group.name, size: ageGroup.customStructure ? group.size : null }];
  });
}
