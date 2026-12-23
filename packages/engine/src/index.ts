// Pure domain rules live here (CLAUDE.md, architecture rule 1).
// No database, framework, clock, or randomness without an injected seed.

export const ENGINE_PACKAGE = "@football/engine" as const;

export * from "./formats.js";
export * from "./clubs.js";
export * from "./pools.js";
export * from "./fixtures.js";
export * from "./standings.js";
export * from "./brackets.js";
export * from "./stages.js";
export * from "./draw.js";
export * from "./bulk.js";
export * from "./schedule.js";
export * from "./squads.js";
export * from "./referees.js";
