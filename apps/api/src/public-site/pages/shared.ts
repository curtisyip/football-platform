import { pitchLabel } from "@football/engine";
import type { DeskFixture, PoolStandings } from "@football/schemas";
import { formatUpdatedAt } from "../format.js";
import { html, type SafeHtml } from "../html.js";
import { HOME_STYLES, renderPage } from "../layout.js";
import { paths } from "../paths.js";
import type { PublicAgeGroup, PublicTournament } from "../public-data.js";

export interface PageContext {
  baseUrl: string;
  path: string;
}

/**
 * The frame of every public page (J5, J9): the site header with a link to each age group
 * and the matches, the content, and the footer with when it last changed and a refresh
 * link. The home page passes its hero and full-width sections (decision 0017); other
 * pages get a single column with breadcrumbs. No JavaScript (N2). Not indexed: these
 * pages are for people with the link, not for search engines (decision 0009 §4).
 */
export function shell(
  ctx: PageContext,
  t: PublicTournament,
  page: {
    title: string;
    description: string;
    crumbs?: { label: string; href: string }[];
    body: SafeHtml;
    wide?: boolean;
    /** The home page: a hero above full-width sections, each with its own container. */
    hero?: SafeHtml;
  },
): string {
  const isHome = page.hero !== undefined;
  const parents = (page.crumbs ?? []).slice(0, -1);
  const notices = noticesBlock(t);
  const header = html`<header class="site"><div class="bar"><a class="brand" href="${paths.tournament(t.id)}">${t.name}</a><nav class="menu" aria-label="Site">${t.ageGroups.map(
    (a) =>
      html`<a href="${paths.ageGroup(t.id, a.id)}"${ctx.path.startsWith(paths.ageGroup(t.id, a.id)) ? html` aria-current="page"` : ""}>${a.name}</a>`,
  )}<a href="${paths.fixtures(t.id)}"${ctx.path === paths.fixtures(t.id) ? html` aria-current="page"` : ""}>Matches</a></nav></div></header>`;
  const main = isHome
    ? html`<main>${page.hero}
${page.body}</main>`
    : html`<main class="page${page.wide ? " wide" : ""}">
${
  parents.length === 0
    ? ""
    : html`<nav class="crumbs" aria-label="Breadcrumb">${parents.map(
        (c, i) => html`${i > 0 ? " › " : ""}<a href="${c.href}">${c.label}</a>`,
      )}</nav>`
}
${notices}<h1>${page.title}</h1>
${page.body}
</main>`;
  const info = t.info;
  const footer = html`<footer class="site-foot"><div class="wrap foot-cols">
<div><p class="foot-name">${t.name}</p><p>${formatDates(t.startDate, t.endDate)}</p>${t.venues.length > 0 ? html`<p>${t.venues.map((v) => v.name).join(" · ")}</p>` : ""}</div>
${t.ageGroups.length === 0 ? "" : html`<nav aria-label="Age groups"><h2>Age groups</h2><ul>${t.ageGroups.map((a) => html`<li><a href="${paths.ageGroup(t.id, a.id)}">${a.name}</a></li>`)}</ul></nav>`}
<nav aria-label="Explore"><h2>Explore</h2><ul><li><a href="${paths.tournament(t.id)}">Home</a></li><li><a href="${paths.fixtures(t.id)}">All matches and results</a></li></ul></nav>
${info.contactName || info.contactEmail ? html`<div><h2>Contact</h2>${info.contactName ? html`<p>${info.contactName}</p>` : ""}${info.contactEmail ? html`<p><a href="mailto:${info.contactEmail}">${info.contactEmail}</a></p>` : ""}</div>` : ""}
</div><div class="wrap foot-base">Last updated <time datetime="${t.updatedAt.toISOString()}">${formatUpdatedAt(t.updatedAt, t.timeZone)}</time>. <a class="refresh" href="${ctx.path}">Refresh</a></div></footer>`;
  return renderPage(
    {
      title: isHome ? t.name : `${page.title} · ${t.name}`,
      description: page.description,
      canonicalUrl: new URL(ctx.path, ctx.baseUrl).toString(),
      imageUrl: new URL("/static/og-default.png", ctx.baseUrl).toString(),
      imageWidth: 1200,
      imageHeight: 630,
      siteName: t.name,
      noindex: true,
    },
    html`${header}
${main}
${footer}`,
    isHome ? HOME_STYLES : undefined,
  );
}

/** Tournament-wide notices (I3): on the home page below the figures, elsewhere above the title. */
export function noticesBlock(t: PublicTournament): SafeHtml | "" {
  return t.notices.length === 0
    ? ""
    : html`<section class="notices" aria-label="Notices">${t.notices.map(
        (n) =>
          html`<p class="notice"><strong>Notice</strong> <span class="muted">${noticeTime(n.createdAt, t.timeZone)}</span><br>${n.text}</p>`,
      )}</section>`;
}

const DECIDER: Record<string, string> = { EXTRA_TIME: "after extra time" };

/** The side that won a penalty shoot-out, from the shoot-out score. */
function shootOutWinner(f: DeskFixture): "HOME" | "AWAY" | null {
  const r = f.result;
  if (r?.decidedBy !== "PENALTIES" || r.homePenalties == null || r.awayPenalties == null) {
    return null;
  }
  if (r.homePenalties === r.awayPenalties) return null;
  return r.homePenalties > r.awayPenalties ? "HOME" : "AWAY";
}

/**
 * How a result ended, in words, when it is not plain: "Kerikeri won 4–3 on penalties",
 * "forfeit". The shoot-out names its winner, since the score itself is level.
 */
export function resultNote(f: DeskFixture): string | null {
  const r = f.result;
  if (!r) {
    if (f.status === "postponed") return "Postponed: new time to be confirmed";
    if (f.status === "cancelled") return "Cancelled";
    return f.status === "in-progress" ? "In progress" : null;
  }
  if (r.outcome === "FORFEIT") {
    const side = r.forfeitedBy === "HOME" ? f.home : f.away;
    return `${side.name} forfeited`;
  }
  if (r.decidedBy === "PENALTIES" && r.homePenalties != null && r.awayPenalties != null) {
    const side = shootOutWinner(f);
    const [won, lost] = [r.homePenalties, r.awayPenalties].sort((a, b) => b - a);
    const name = side === "HOME" ? f.home.name : side === "AWAY" ? f.away.name : null;
    return name ? `${name} won ${won}–${lost} on penalties` : `${won}–${lost} on penalties`;
  }
  return r.decidedBy ? (DECIDER[r.decidedBy] ?? null) : null;
}

/**
 * The side to show in bold: a knockout's winner, or in a pool the side that scored more,
 * or that won the shoot-out (decision 0011 §4).
 */
function winnerOf(f: DeskFixture): "HOME" | "AWAY" | null {
  if (f.stage !== "POOL") return f.winner;
  const r = f.result;
  if (!r) return null;
  if (r.homeGoals === r.awayGoals) return shootOutWinner(f);
  return r.homeGoals > r.awayGoals ? "HOME" : "AWAY";
}

/** "Sat 16 Jan 08:40", in the tournament's time zone. */
function noticeTime(at: Date, timeZone: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return `${formatMatchDay(`${parts.year}-${parts.month}-${parts.day}`)} ${parts.hour}:${parts.minute}`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Sun 15 Feb": a match day (decision 0012 §7), a calendar date, so read in UTC. */
export function formatMatchDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/**
 * Matches in the order they are played: by match day (undated last), then kick-off
 * (matches without one after those with one), then sequence.
 */
export function inPlayOrder(fixtures: readonly DeskFixture[]): DeskFixture[] {
  const day = (f: DeskFixture) => f.matchDay ?? "9999-12-31";
  const kickOff = (f: DeskFixture) => f.placement?.startsAt ?? "~";
  return [...fixtures].sort(
    (x, y) =>
      day(x).localeCompare(day(y)) ||
      kickOff(x).localeCompare(kickOff(y)) ||
      x.sequence - y.sequence,
  );
}

/** "Pitch 3" for a bare number, otherwise the pitch's own name (decision 0014). */
export const pitchName = (f: DeskFixture) =>
  f.placement ? pitchLabel(f.placement.venueName, f.placement.pitchName, false) : null;

/** When and where, as a label prefix: "Sat 16 Jan 09:00 · Pitch 1", or the day alone. */
function whenWhere(f: DeskFixture, withDay: boolean): string | null {
  const day = withDay && f.matchDay ? formatMatchDay(f.matchDay) : null;
  if (!f.placement) return day;
  return `${day ? `${day} ` : ""}${f.placement.time} · ${pitchName(f)}`;
}

/**
 * A match: label (after its kick-off and pitch once placed, and its match day if it has
 * one and `withDay`), both sides (linked to team pages once known) and the score.
 */
export function matchItem(
  tournamentId: string,
  f: DeskFixture,
  label = f.label,
  withDay = true,
): SafeHtml {
  const winner = winnerOf(f);
  const side = (which: "HOME" | "AWAY") => {
    const team = which === "HOME" ? f.home : f.away;
    const goals = f.result ? (which === "HOME" ? f.result.homeGoals : f.result.awayGoals) : null;
    const cls = winner === which ? "win" : "";
    const name =
      team.id === null
        ? html`<span class="ph">${team.name}</span>`
        : html`<a href="${paths.team(tournamentId, team.id)}">${team.name}</a>`;
    return html`<div class="side"><span class="${cls}">${name}</span><span class="${cls}">${goals ?? ""}</span></div>`;
  };
  const note = resultNote(f);
  const when = whenWhere(f, withDay);
  const shown = when ? `${when} · ${label}` : label;
  // A rescheduled match shows its old time struck through and when it changed (I4).
  const change = f.lastChange;
  const moved =
    change?.kind === "RESCHEDULE" && change.before && f.placement
      ? {
          old: `${formatMatchDay(change.before.date)} ${change.before.time} · ${pitchLabel("", change.before.pitchName, false)}`,
          at: `${formatMatchDay(change.atLocal.date)} ${change.atLocal.time}`,
        }
      : null;
  return html`<li class="match"><div class="label">${
    moved ? html`<s>${moved.old}</s> ` : ""
  }${shown}</div>${side("HOME")}${side("AWAY")}${
    note ? html`<div class="note">${note}</div>` : ""
  }${moved ? html`<div class="note">Time changed ${moved.at}</div>` : ""}${f.notices.map(
    (n) =>
      html`<div class="notice"><strong>Notice</strong> <span class="muted">${formatMatchDay(n.atLocal.date)} ${n.atLocal.time}</span><br>${n.text}</div>`,
  )}${
    f.flags.includes("withdrawn-team") ? html`<span class="badge">Withdrawn team</span>` : ""
  }</li>`;
}

export function matchList(
  tournamentId: string,
  fixtures: readonly DeskFixture[],
  label?: (f: DeskFixture) => string,
  withDay = true,
): SafeHtml {
  if (fixtures.length === 0) return html`<p class="muted">No matches.</p>`;
  return html`<ul class="matches">${fixtures.map((f) => matchItem(tournamentId, f, label ? label(f) : f.label, withDay))}</ul>`;
}

/** A pool's table (H1). Shown only where the age group's standings are public (J6). */
export function standingsTable(
  tournamentId: string,
  s: PoolStandings,
  highlight?: string,
): SafeHtml {
  return html`<div class="table"><table aria-label="${s.groupName} standings">
<thead><tr><th>Pos</th><th>Team</th><th class="n">P</th><th class="n hide-sm">W</th><th class="n hide-sm">D</th><th class="n hide-sm">L</th><th class="n">GD</th><th class="n">Pts</th></tr></thead>
<tbody>${s.rows.map(
    (r) =>
      html`<tr${r.team.id === highlight ? html` class="me"` : ""}><td>${r.position}${r.tied ? "=" : ""}</td><td><a href="${paths.team(tournamentId, r.team.id)}">${r.team.name}</a>${r.withdrawn ? html` <span class="badge">Withdrawn</span>` : ""}</td><td class="n">${r.played}</td><td class="n hide-sm">${r.won}</td><td class="n hide-sm">${r.drawn}</td><td class="n hide-sm">${r.lost}</td><td class="n">${r.goalDifference > 0 ? `+${r.goalDifference}` : r.goalDifference}</td><td class="n pts">${r.points}</td></tr>`,
  )}</tbody></table></div>
${s.complete ? "" : html`<p class="muted">Positions are provisional until every pool match has a result.</p>`}`;
}

const ORDINAL = ["", "1st", "2nd", "3rd"];
export const ordinal = (n: number) => ORDINAL[n] ?? `${n}th`;

/** "16–17 Jan 2027" or "16 Jan 2027". Dates are calendar days, so read them in UTC. */
export function formatDates(start: Date, end: Date): string {
  const day = (d: Date, withMonth: boolean, withYear: boolean) =>
    new Intl.DateTimeFormat("en-NZ", {
      timeZone: "UTC",
      day: "numeric",
      ...(withMonth ? { month: "short" } : {}),
      ...(withYear ? { year: "numeric" } : {}),
    }).format(d);
  if (start.getTime() === end.getTime()) return day(start, true, true);
  const sameMonth =
    start.getUTCMonth() === end.getUTCMonth() && start.getUTCFullYear() === end.getUTCFullYear();
  return `${day(start, !sameMonth, start.getUTCFullYear() !== end.getUTCFullYear())}–${day(end, true, true)}`;
}

/** "Cup and Plate", or "Final" in one group then a final (decision 0011). */
export function knockoutNames(a: PublicAgeGroup): string {
  return a.brackets.map((b) => b.name).join(" and ") || "knockouts";
}
