// Pure domain rules live here (CLAUDE.md, architecture rule 1).
// No database, framework, clock, or randomness without an injected seed.
// Modules are added from Phase 2 onward: fixtures, standings, brackets, draw, conflicts.

/** Placeholder export so the package builds and can be imported before Phase 2. */
export const ENGINE_PACKAGE = "@football/engine" as const;
