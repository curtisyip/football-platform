/**
 * Bulk schedule changes (I6 to I9; decision 0015): shift a time range by N minutes, or
 * move one pitch's matches to another pitch. Pure: picks the matches and their new slots;
 * the API applies them and reports the conflicts they create.
 */

export type BulkOperation =
  | { kind: "shift"; minutes: number; pitchId: string | null }
  | { kind: "move-pitch"; fromPitchId: string; toPitchId: string };

export interface BulkMatch {
  id: string;
  pitchId: string | null;
  /** Kick-off, ms since the epoch; null when not placed. */
  start: number | null;
  /** A match under way or decided is left where it is (I9). */
  progress: "in-progress" | "finished" | null;
}

export interface BulkPlan {
  moves: { id: string; pitchId: string; start: number }[];
  skipped: { id: string; reason: "in-progress" | "finished" }[];
}

/**
 * The matches kicking off from `range.from` to `range.to` (both inclusive) on the
 * operation's pitch (any pitch for a shift without one), and where each goes. Matches in
 * progress or finished are skipped and listed (I9). Ordered by kick-off, then id.
 */
export function planBulk(
  matches: readonly BulkMatch[],
  operation: BulkOperation,
  range: { from: number; to: number },
): BulkPlan {
  const onPitch = (pitchId: string | null) =>
    operation.kind === "shift"
      ? operation.pitchId === null || pitchId === operation.pitchId
      : pitchId === operation.fromPitchId;
  const selected = matches
    .filter(
      (m): m is BulkMatch & { pitchId: string; start: number } =>
        m.start !== null &&
        m.pitchId !== null &&
        m.start >= range.from &&
        m.start <= range.to &&
        onPitch(m.pitchId),
    )
    .sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
  const plan: BulkPlan = { moves: [], skipped: [] };
  for (const m of selected) {
    if (m.progress) {
      plan.skipped.push({ id: m.id, reason: m.progress });
    } else if (operation.kind === "shift") {
      plan.moves.push({
        id: m.id,
        pitchId: m.pitchId,
        start: m.start + operation.minutes * 60_000,
      });
    } else {
      plan.moves.push({ id: m.id, pitchId: operation.toPitchId, start: m.start });
    }
  }
  return plan;
}

/** The operation that undoes this one (I8): shift back, or move back to the first pitch. */
export function oppositeOperation(operation: BulkOperation): BulkOperation {
  return operation.kind === "shift"
    ? { ...operation, minutes: -operation.minutes }
    : { kind: "move-pitch", fromPitchId: operation.toPitchId, toPitchId: operation.fromPitchId };
}
