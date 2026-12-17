/**
 * Club names (C3; decision 0004 §6). An exact match on the name key reuses a club; a
 * similar name only produces a warning, never a block (CLAUDE.md, rule 6).
 */

/** The stored key: lower case, trimmed, single spaces. Equal keys are the same club. */
export function clubNameKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Words that do not tell clubs apart: "Ponsonby AFC" and "Ponsonby" are likely the same. */
const FILLER_WORDS = new Set([
  "afc",
  "fc",
  "sc",
  "club",
  "football",
  "soccer",
  "association",
  "assn",
  "inc",
  "incorporated",
  "the",
  "and",
]);

/** A looser key for spotting likely duplicates: no accents, punctuation or filler words. */
export function clubCompareKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{Mark}/gu, "")
    .toLowerCase()
    .replace(/\./g, "") // "F.C." is "fc"
    .replace(/[^\p{Letter}\p{Number}]+/gu, " ")
    .split(" ")
    .filter((word) => word && !FILLER_WORDS.has(word))
    .join(" ");
}

/** Levenshtein distance, stopping early once it exceeds `limit`. */
function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + cost,
      );
      current.push(value);
      rowMin = Math.min(rowMin, value);
    }
    if (rowMin > limit) return limit + 1;
    previous = current;
  }
  return previous[b.length] ?? limit + 1;
}

/**
 * Existing clubs whose names look like `name` but are not the same club: same words once
 * filler words and punctuation are ignored, or a small typo (none under 4 letters, 1 letter
 * up to 7, 2 from 8 letters). Exact key matches are excluded, because those reuse the club.
 */
export function findSimilarClubs<T extends { name: string }>(
  name: string,
  clubs: readonly T[],
): T[] {
  const key = clubNameKey(name);
  const compare = clubCompareKey(name);
  if (!compare) return [];
  // Very short names (under 4 letters once filler words go) must match exactly.
  const limit = compare.length >= 8 ? 2 : compare.length >= 4 ? 1 : 0;
  return clubs.filter((club) => {
    if (clubNameKey(club.name) === key) return false;
    const other = clubCompareKey(club.name);
    return other !== "" && editDistance(compare, other, limit) <= limit;
  });
}
