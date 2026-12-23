/**
 * Invented development data (C6). For development and tests only: never real people.
 * Deliberately messy, so warnings and edge cases show up while developing:
 * - similar club names: "Eastern Suburbs AFC" / "Eastern Suburb AFC" / "Eastern Suburbs";
 *   "Te Atatū United" / "Te Atatu United"
 * - the same club typed with different spacing and case: "Bayview Olympic" / "  bayview   OLYMPIC "
 * - a missing seed in every age group
 * - two teams from one club in the same age group, seeded 1 and 8 so the snake placement
 *   puts both in Pool A (a same-club warning)
 * - some teams without a contact
 */
export const DEV_ORGANISER = {
  email: "dev@example.test",
  name: "Dev Organiser",
  /** Local development only. */
  password: "dev password for local use only",
};

/** A desk volunteer with access to each seeded tournament (A2). Same local-only password. */
export const DEV_DESK = {
  email: "desk@example.test",
  name: "Dev Desk",
  password: DEV_ORGANISER.password,
};

/** Manages the first U9 team's squad (decision 0018). Invented, like every seeded row. */
export const DEV_MANAGER = {
  email: "manager@example.test",
  name: "Dev Manager",
  password: DEV_ORGANISER.password,
};

/** Referees the first three U10 matches (decision 0018). */
export const DEV_REFEREE = {
  email: "referee@example.test",
  name: "Dev Referee",
  password: DEV_ORGANISER.password,
};

/** Invented players for that squad: no real child's details, ever. */
export const DEV_PLAYERS = [
  {
    fullName: "Ari Example",
    birthDate: "2018-02-14",
    shirtNumber: 1,
    passportNumber: "DEV001",
    passportExpiry: "2030-12-31",
  },
  {
    fullName: "Bo Sample",
    birthDate: "2018-07-01",
    shirtNumber: 7,
    passportNumber: null,
    passportExpiry: null,
  },
  {
    fullName: "Cam Placeholder",
    birthDate: "2017-11-30",
    shirtNumber: 10,
    passportNumber: "DEV003",
    passportExpiry: "2027-01-01",
  },
] as const;

/**
 * Invented results the seed script enters (G3), so the desk and standings have something
 * to show: every U9 match (Pool D all 1-1, a tie for the organiser to decide), and U10's
 * first two rounds. null: no result yet.
 */
export function seedScore(
  ageGroupName: string,
  fixture: { poolName: string; round: number; sequence: number },
): [number, number] | null {
  if (ageGroupName === "U9") {
    if (fixture.poolName === "D") return [1, 1];
    return [(fixture.sequence * 7 + 3) % 5, (fixture.sequence * 3 + 1) % 4];
  }
  if (ageGroupName === "U10" && fixture.round <= 2) {
    return [(fixture.sequence * 5 + 2) % 4, (fixture.sequence * 2) % 3];
  }
  return null;
}

export const SEED_ACTOR = { script: "seed script" } as const;

export const VENUES = [
  { name: "Kauri Park Domain", address: "1 Example Road", pitches: ["1", "2", "3", "4", "5", "6"] },
  { name: "Harbourside Reserve", address: null, pitches: ["A", "B"] },
];

export const AGE_GROUPS = ["U9", "U10", "U11", "U12"] as const;

/**
 * 16 teams per age group as [club name as typed, team name before the age group].
 * The order is the seed order (index 0 = seed 1).
 */
const ROWS: readonly (readonly [string, string])[] = [
  ["Harbourside AFC", "Harbourside"],
  ["Kauri Park FC", "Kauri Park"],
  ["Eastern Suburbs AFC", "Eastern Suburbs"],
  ["Riverside Rovers", "Riverside Rovers"],
  ["Northcote City", "Northcote City"],
  ["Pōhutukawa FC", "Pōhutukawa"],
  ["Lakeside United", "Lakeside United"],
  ["Harbourside AFC", "Harbourside White"], // same club as seed 1: both land in Pool A
  ["Te Atatū United", "Te Atatū United"],
  ["Westgate Wanderers", "Westgate Wanderers"],
  ["Bayview Olympic", "Bayview Olympic"],
  ["Summit Rangers", "Summit Rangers"],
  ["Eastern Suburb AFC", "Eastern Suburbs Blue"], // typo of an existing club: similar-club warning
  ["Coastal Athletic", "Coastal Athletic"],
  ["  bayview   OLYMPIC ", "Bayview Olympic Gold"], // same club as "Bayview Olympic", typed differently
  ["Te Atatu United", "Te Atatu United Reds"], // no macron: similar-club warning
];

export interface SeedTeam {
  name: string;
  clubName: string;
  seed: number | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
}

/** The 16 teams of one age group. Seed 12 is missing; every fifth team has no contact. */
export function teamsFor(ageGroup: string, ageGroupIndex: number): SeedTeam[] {
  return ROWS.map(([clubName, label], index) => {
    const n = ageGroupIndex * 16 + index + 1;
    const hasContact = index % 5 !== 4;
    return {
      name: `${label} ${ageGroup}`,
      clubName,
      seed: index === 11 ? null : index + 1,
      contactName: hasContact ? `Contact ${n}` : null,
      contactEmail: hasContact ? `contact${n}@example.test` : null,
      contactPhone: hasContact && index % 2 === 0 ? `021 000 ${String(n).padStart(4, "0")}` : null,
    };
  });
}

/** Age groups placed into pools by the snake order of seeds; the last is left unplaced. */
export const PLACED_AGE_GROUPS = ["U9", "U10", "U11"];

/**
 * Age groups whose draw the seed script locks, creating pool fixtures (D4, E1). U11 stays
 * placed but unlocked, to try locking; U12 stays unplaced, to try placement.
 */
export const LOCKED_AGE_GROUPS: readonly string[] = ["U9", "U10"];
