/**
 * Public page URLs (J1, J2; decision 0009 §1). Built from ids, which never change, so a
 * link shared in WhatsApp keeps working whatever is renamed.
 */
export const paths = {
  tournament: (t: string) => `/t/${t}`,
  fixtures: (t: string) => `/t/${t}/fixtures`,
  ageGroup: (t: string, a: string) => `/t/${t}/a/${a}`,
  pool: (t: string, a: string, p: string) => `/t/${t}/a/${a}/pool/${p}`,
  /** A stage or a section of one, by its slug ("cup", "playoff-a"). */
  bracket: (t: string, a: string, b: string) => `/t/${t}/a/${a}/${b}`,
  team: (t: string, team: string) => `/t/${t}/team/${team}`,
  /** One match (J10; decision 0019). */
  match: (t: string, m: string) => `/t/${t}/m/${m}`,
  /** Teams, clubs, age groups and pitches by name (J10). */
  search: (t: string) => `/t/${t}/search`,
  /** Awards, goals and scorers (J13; decision 0019). */
  stats: (t: string) => `/t/${t}/stats`,
};
