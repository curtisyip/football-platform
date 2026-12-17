/** Eight stored positions as four quarter-final pairs (a database check keeps it at 8). */
export function pairs(flat: readonly string[]): [string, string][] {
  return [0, 2, 4, 6].map((i) => [flat[i] ?? "", flat[i + 1] ?? ""]);
}
