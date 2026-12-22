import type { StandingsRules } from "@football/engine";
import type { DeskFixture } from "@football/schemas";
import type { Prisma } from "../generated/prisma/client.js";
import { bracketDeskFixtures, loadAgeGroupState } from "./age-group-state.js";
import { DESK_FIXTURE_INCLUDE, toDeskFixture } from "./desk-fixture.js";

type Db = Prisma.TransactionClient;

/**
 * Every fixture of a tournament's locked age groups as the desk sees it, bracket sides
 * resolved from standings and results, in age group then sequence order. Also returns
 * each locked age group's state, for callers that need its structure.
 */
export async function tournamentFixtures(db: Db, tournamentId: string, rules: StandingsRules) {
  const [ageGroups, rows] = await Promise.all([
    db.ageGroup.findMany({
      where: { tournamentId, drawLockedAt: { not: null } },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true },
    }),
    db.fixture.findMany({
      where: { ageGroup: { tournamentId } },
      include: DESK_FIXTURE_INCLUDE,
      orderBy: [
        { ageGroup: { sortOrder: "asc" } },
        { ageGroup: { name: "asc" } },
        { sequence: "asc" },
      ],
    }),
  ]);
  const bracket = new Map<string, DeskFixture>();
  const states = new Map<string, Awaited<ReturnType<typeof loadAgeGroupState>>>();
  for (const ageGroup of ageGroups) {
    const state = await loadAgeGroupState(db, ageGroup.id);
    states.set(ageGroup.id, state);
    for (const [id, f] of bracketDeskFixtures(state, rules)) bracket.set(id, f);
  }
  const fixtures = rows.map((f) => bracket.get(f.id) ?? toDeskFixture(f));
  return { ageGroups, fixtures, states, codes: new Map(rows.map((f) => [f.id, f.code])) };
}
