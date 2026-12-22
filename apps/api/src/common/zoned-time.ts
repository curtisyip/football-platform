/**
 * Wall-clock times in a tournament's time zone (decision 0014). Kick-offs are stored as
 * instants; the organiser enters and reads them as a local date and time.
 */

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** The local date (YYYY-MM-DD) and time (HH:mm) of an instant. */
export function toZoned(instant: Date, timeZone: string): { date: string; time: string } {
  const parts = Object.fromEntries(
    formatter(timeZone)
      .formatToParts(instant)
      .map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

/** How far the zone's wall clock is ahead of UTC at an instant, in milliseconds. */
function offsetAt(ms: number, timeZone: string): number {
  const { date, time } = toZoned(new Date(ms), timeZone);
  const asUtc = Date.parse(`${date}T${time}:00Z`);
  return asUtc - Math.floor(ms / 60_000) * 60_000;
}

/**
 * The instant of a local date and time. A time skipped by a daylight-saving change moves
 * forward by the change; a time that happens twice takes the first.
 */
export function fromZoned(date: string, time: string, timeZone: string): Date {
  const wall = Date.parse(`${date}T${time}:00Z`);
  const DAY = 86_400_000;
  // The zone's offsets either side of any change near this day.
  const earlyOffset = offsetAt(wall - DAY, timeZone);
  const lateOffset = offsetAt(wall + DAY, timeZone);
  const fits = [wall - earlyOffset, wall - lateOffset]
    .filter((ms) => {
      const shown = toZoned(new Date(ms), timeZone);
      return shown.date === date && shown.time === time;
    })
    .sort((a, b) => a - b);
  // A skipped time keeps the offset from before the change, which moves it forward.
  return new Date(fits[0] ?? wall - earlyOffset);
}
