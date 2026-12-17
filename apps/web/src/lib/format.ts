const dayFormat = new Intl.DateTimeFormat("en-NZ", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** "Sat 16 Jan 2027" or "Sat 16 Jan 2027 – Sun 17 Jan 2027" for calendar dates (YYYY-MM-DD). */
export function formatDateRange(start: string, end: string): string {
  const format = (d: string) => dayFormat.format(new Date(`${d}T00:00:00Z`)).replace(",", "");
  return start === end ? format(start) : `${format(start)} – ${format(end)}`;
}

/** A message for a failed request: the API's own message when it sent one. */
export function errorMessage(error: unknown): string {
  return error instanceof Error && error.name === "ApiError"
    ? error.message
    : "Something went wrong. Check your connection and try again.";
}
