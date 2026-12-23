/**
 * Referee clashes (R2; decision 0018 §6): one referee appointed to two matches whose
 * times overlap. A warning, never a block (rule 6).
 */

const MINUTE = 60_000;

export interface RefereeMatch {
  fixtureId: string;
  /** Shown in messages, e.g. "U10 Pool A, round 1". */
  label: string;
  refereeId: string;
  refereeName: string;
  /** Kick-off in milliseconds; null when not placed (never clashes). */
  start: number | null;
}

export interface RefereeClash {
  refereeId: string;
  /** The two fixtures, in kick-off order. */
  fixtureIds: [string, string];
  message: string;
}

export function refereeClashes(
  matches: readonly RefereeMatch[],
  matchMinutes: number,
  formatTime: (ms: number) => string,
): RefereeClash[] {
  const length = matchMinutes * MINUTE;
  type Placed = RefereeMatch & { start: number };
  const byReferee = new Map<string, Placed[]>();
  for (const m of matches) {
    if (m.start === null) continue;
    const list = byReferee.get(m.refereeId) ?? [];
    list.push(m as Placed);
    byReferee.set(m.refereeId, list);
  }
  const out: RefereeClash[] = [];
  for (const list of byReferee.values()) {
    list.sort((a, b) => a.start - b.start || a.label.localeCompare(b.label));
    for (let i = 0; i < list.length; i++) {
      const a = list[i] as Placed;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j] as Placed;
        if (b.start >= a.start + length) break; // sorted: later ones start later still
        out.push({
          refereeId: a.refereeId,
          fixtureIds: [a.fixtureId, b.fixtureId],
          message: `${a.refereeName} is appointed to ${a.label} at ${formatTime(a.start)} and ${b.label} at ${formatTime(b.start)}, which overlap.`,
        });
      }
    }
  }
  return out;
}
