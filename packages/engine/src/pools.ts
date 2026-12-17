/**
 * Pool placement checks (D3). Two teams from the same club in one pool is a warning,
 * never a block (CLAUDE.md, rule 6).
 */
export interface PlacedTeam {
  teamName: string;
  clubId: string;
  clubName: string;
  /** null when the team is not in a pool yet. */
  poolName: string | null;
}

export interface SameClubInPool {
  poolName: string;
  clubName: string;
  teamNames: string[];
}

/** Every pool that holds more than one team from the same club, in pool then club order. */
export function findSameClubInPools(teams: readonly PlacedTeam[]): SameClubInPool[] {
  const groups = new Map<string, SameClubInPool>();
  for (const team of teams) {
    if (team.poolName === null) continue;
    const key = `${team.poolName}\u0000${team.clubId}`;
    const group = groups.get(key) ?? {
      poolName: team.poolName,
      clubName: team.clubName,
      teamNames: [],
    };
    group.teamNames.push(team.teamName);
    groups.set(key, group);
  }
  return [...groups.values()]
    .filter((g) => g.teamNames.length > 1)
    .map((g) => ({ ...g, teamNames: [...g.teamNames].sort() }))
    .sort((a, b) => a.poolName.localeCompare(b.poolName) || a.clubName.localeCompare(b.clubName));
}

/** The plain-language warning for one same-club pool. */
export function sameClubMessage(group: SameClubInPool): string {
  return `Pool ${group.poolName} has ${group.teamNames.length} ${group.clubName} teams: ${group.teamNames.join(", ")}.`;
}

/** The lowest free draw position (1 to poolSize) in a pool, or null if the pool is full. */
export function nextFreePosition(
  taken: readonly (number | null)[],
  poolSize: number,
): number | null {
  for (let position = 1; position <= poolSize; position++) {
    if (!taken.includes(position)) return position;
  }
  return null;
}
