/**
 * CSV for spreadsheets (K1; decision 0016): RFC 4180 quoting, CRLF line ends, and a byte
 * order mark so Excel reads macrons (Waitākere) as UTF-8. A text cell that starts like a
 * formula gets a leading apostrophe, so a team name can never run as one.
 */
export type Cell = string | number | null;

const FORMULA_START = /^[=+\-@\t\r]/;

function cell(value: Cell): string {
  if (value === null) return "";
  if (typeof value === "number") return String(value);
  const text = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(rows: readonly (readonly Cell[])[]): string {
  return `\uFEFF${rows.map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;
}
