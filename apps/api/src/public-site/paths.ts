/**
 * Public page URLs (J1, J2; decision 0009 §1). Built from ids, which never change, so a
 * link shared in WhatsApp keeps working whatever is renamed.
 */
export const paths = {
  tournament: (t: string) => `/t/${t}`,
  fixtures: (t: string) => `/t/${t}/fixtures`,
  ageGroup: (t: string, a: string) => `/t/${t}/a/${a}`,
  pool: (t: string, a: string, p: string) => `/t/${t}/a/${a}/pool/${p}`,
  bracket: (t: string, a: string, b: "CUP" | "PLATE") => `/t/${t}/a/${a}/${b.toLowerCase()}`,
  team: (t: string, team: string) => `/t/${t}/team/${team}`,
};
