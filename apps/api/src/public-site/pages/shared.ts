import { pitchLabel } from "@football/engine";
import type { DeskFixture, PoolStandings } from "@football/schemas";
import { formatUpdatedAt } from "../format.js";
import { html, SafeHtml } from "../html.js";
import { renderPage } from "../layout.js";
import { paths } from "../paths.js";
import type { PublicAgeGroup, PublicTournament } from "../public-data.js";

export interface PageContext {
  baseUrl: string;
  path: string;
}

/**
 * The frame of every public page (J5, J9, J10): a white header with each age group and
 * the matches, a dark page head with the title in a box (the tournament photo behind it
 * when there is one), the content, and the footer with when it last changed and a refresh
 * link. The home page passes its own hero instead of the page head (decision 0017).
 * Core content needs no JavaScript (N2). Not indexed: these pages are for people with the
 * link, not for search engines (decision 0009 §4).
 */
export function shell(
  ctx: PageContext,
  t: PublicTournament,
  page: {
    title: string;
    description: string;
    crumbs?: { label: string; href: string }[];
    body: SafeHtml;
    /** Under the title in the page head, e.g. "Group play". */
    subtitle?: string;
    /** In the page head under the title: links, a team's record. */
    head?: SafeHtml | "" | undefined;
    /** Between the page head and the content: counters, progress. */
    strip?: SafeHtml | "" | undefined;
    /** The home page: a hero above full-width sections, each with its own container. */
    hero?: SafeHtml;
  },
): string {
  const isHome = page.hero !== undefined;
  const parents = (page.crumbs ?? []).slice(0, -1);
  const notices = noticesBlock(t);
  const photo = t.info.heroImageUrl;
  const header = html`<header class="site" data-t="${t.id}" data-v="${t.version}"><div class="bar"><a class="brand" href="${paths.tournament(t.id)}">${t.name}</a><nav class="menu" aria-label="Site">${t.ageGroups.map(
    (a) =>
      html`<a href="${paths.ageGroup(t.id, a.id)}"${ctx.path.startsWith(paths.ageGroup(t.id, a.id)) ? html` aria-current="page"` : ""}>${a.name}</a>`,
  )}<a href="${paths.fixtures(t.id)}"${ctx.path === paths.fixtures(t.id) ? html` aria-current="page"` : ""}>Matches</a><a href="${paths.stats(t.id)}"${ctx.path === paths.stats(t.id) ? html` aria-current="page"` : ""}>Stats</a></nav></div></header>`;
  const pagehead = html`<div class="pagehead${photo ? " has-media" : ""}"${photo ? html` style="background-image:url('${photo}')"` : ""}><div class="wrap">
<nav class="crumbs" aria-label="Breadcrumb"><a href="${paths.tournament(t.id)}">Home</a>${parents.map(
    (c) => html`<span class="sep" aria-hidden="true">›</span><a href="${c.href}">${c.label}</a>`,
  )}</nav>
<div class="titlebox"><h1>${page.title}</h1>${page.subtitle ? html`<p class="sub">${page.subtitle}</p>` : ""}</div>
${page.head ?? ""}</div></div>`;
  const main = isHome
    ? html`<main>${page.hero}
${page.body}</main>`
    : html`${pagehead}
${page.strip ?? ""}
<main class="page">
${notices}${page.body}
</main>`;
  const info = t.info;
  const footer = html`<footer class="site-foot"><div class="wrap foot-cols">
<div><p class="foot-name">${t.name}</p><p>${formatDates(t.startDate, t.endDate)}</p>${t.venues.length > 0 ? html`<p>${t.venues.map((v) => v.name).join(" · ")}</p>` : ""}</div>
${t.ageGroups.length === 0 ? "" : html`<nav aria-label="Age groups"><h2>Age groups</h2><ul>${t.ageGroups.map((a) => html`<li><a href="${paths.ageGroup(t.id, a.id)}">${a.name}</a></li>`)}</ul></nav>`}
<nav aria-label="Explore"><h2>Explore</h2><ul><li><a href="${paths.tournament(t.id)}">Home</a></li><li><a href="${paths.fixtures(t.id)}">All matches and results</a></li><li><a href="${paths.search(t.id)}">Find a team</a></li><li><a href="${paths.stats(t.id)}">Awards and statistics</a></li></ul></nav>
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
      theme: t.info.theme,
      script: true,
    },
    html`${header}
${main}
${footer}`,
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
export function winnerOf(f: DeskFixture): "HOME" | "AWAY" | null {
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

/** A club's badge: its logo once it has one (decision 0019), otherwise its initials. */
export function crest(t: PublicTournament, teamId: string | null): SafeHtml {
  const c = teamId ? t.crests.get(teamId) : undefined;
  if (c?.logoUrl) {
    return html`<span class="crest"><img src="${c.logoUrl}" alt="" width="30" height="30" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span>`;
  }
  return html`<span class="crest" aria-hidden="true">${c?.initials ?? ""}</span>`;
}

/** A rescheduled match's old time struck through, and when it changed (I4). */
export function movedNote(f: DeskFixture): SafeHtml | null {
  const change = f.lastChange;
  if (change?.kind !== "RESCHEDULE" || !change.before || !f.placement) return null;
  const old = `${formatMatchDay(change.before.date)} ${change.before.time} · ${pitchLabel("", change.before.pitchName, false)}`;
  return html`<s>${old}</s> Time changed ${formatMatchDay(change.atLocal.date)} ${change.atLocal.time}`;
}

/** The large badge at the top of a team or match page. */
export function bigCrest(t: PublicTournament, teamId: string | null): SafeHtml {
  return new SafeHtml(crest(t, teamId).value.replace('class="crest"', 'class="teamcrest"'));
}

/** "Sat 16 Jan · Pitch 1, Kauri Park" or the day alone; null when neither is known. */
function where(f: DeskFixture, withDay: boolean): string | null {
  const day = withDay ? (f.placement?.date ?? f.matchDay) : null;
  const dayText = day ? formatMatchDay(day) : null;
  if (!f.placement) return dayText;
  const pitch = pitchName(f) ?? "";
  return [dayText, pitch].filter(Boolean).join(" · ");
}

/**
 * A match card (J10; decision 0019): a tag with the kick-off time (ticked once played),
 * both teams on dark rows with their badges, linked once known, the score at the right
 * with the winner's highlighted, then the match label and where it is played.
 */
export function matchItem(
  t: PublicTournament,
  f: DeskFixture,
  label = f.label,
  withDay = true,
): SafeHtml {
  const winner = winnerOf(f);
  const side = (which: "HOME" | "AWAY") => {
    const team = which === "HOME" ? f.home : f.away;
    const goals = f.result ? (which === "HOME" ? f.result.homeGoals : f.result.awayGoals) : null;
    const name =
      team.id === null
        ? html`<span class="ph">${team.name}</span>`
        : html`<a href="${paths.team(t.id, team.id)}">${team.name}</a>`;
    return html`<div class="side${winner === which ? " win" : ""}">${crest(t, team.id)}<span class="nm">${name}</span><span class="sc">${goals === null ? "" : String(goals)}</span></div>`;
  };
  const note = resultNote(f);
  const place = where(f, withDay);
  const penalties = f.result?.decidedBy === "PENALTIES";
  const tags: SafeHtml[] = [];
  if (f.status === "postponed") tags.push(html`<span class="tag warn">Postponed</span>`);
  else if (f.status === "cancelled") tags.push(html`<span class="tag warn">Cancelled</span>`);
  else if (f.status === "in-progress") tags.push(html`<span class="tag live">Live</span>`);
  if (penalties) tags.push(html`<span class="tag">Penalties</span>`);
  if (f.placement) {
    tags.push(html`<span class="tag${f.result ? " done" : ""}">${f.placement.time}</span>`);
  }
  const moved = movedNote(f);
  return html`<li class="match" data-teams="${f.home.id ?? ""} ${f.away.id ?? ""}" aria-label="${label}: ${f.home.name} v ${f.away.name}">${
    tags.length > 0 ? html`<div class="tags">${tags}</div>` : ""
  }${side("HOME")}${side("AWAY")}${note ? html`<div class="note">${note}</div>` : ""}${
    moved ? html`<div class="note">${moved}</div>` : ""
  }${f.notices.map(
    (n) =>
      html`<div class="notice"><strong>Notice</strong> <span class="muted">${formatMatchDay(n.atLocal.date)} ${n.atLocal.time}</span><br>${n.text}</div>`,
  )}<div class="meta"><span><a href="${paths.match(t.id, f.id)}">${label}</a>${
    f.flags.includes("withdrawn-team") ? html` <span class="badge">Withdrawn team</span>` : ""
  }</span>${place ? html`<span>${place}</span>` : ""}</div></li>`;
}

export function matchList(
  t: PublicTournament,
  fixtures: readonly DeskFixture[],
  label?: (f: DeskFixture) => string,
  withDay = true,
): SafeHtml {
  if (fixtures.length === 0) return html`<p class="muted">No matches.</p>`;
  return html`<ul class="matches">${fixtures.map((f) => matchItem(t, f, label ? label(f) : f.label, withDay))}</ul>`;
}

/**
 * A group's table (H1, J10): dark rows with each club's badge, W D L, goals and points
 * highlighted. Shown only where the age group's standings are public (J6).
 */
export function standingsTable(
  t: PublicTournament,
  s: PoolStandings,
  highlight?: string,
  /** Links the group's name, e.g. to its own page. */
  href?: string,
): SafeHtml {
  return html`<div class="table"><table aria-label="${s.groupName} standings">
<thead><tr><th class="pos" aria-label="Position"></th><th class="grp" colspan="2">${href ? html`<a href="${href}">${s.groupName}</a>` : s.groupName}</th><th class="n">P</th><th class="n hide-sm">W</th><th class="n hide-sm">D</th><th class="n hide-sm">L</th><th class="n hide-sm">Goals</th><th class="n">GD</th><th class="pts">Pts</th></tr></thead>
<tbody>${s.rows.map(
    (r) =>
      html`<tr${r.team.id === highlight ? html` class="me"` : ""}><td class="pos">${r.position}${r.tied ? "=" : ""}</td><td style="padding:0;width:2.4rem">${crest(t, r.team.id)}</td><td class="tm"><a href="${paths.team(t.id, r.team.id)}">${r.team.name}</a>${r.withdrawn ? html` <span class="badge">Withdrawn</span>` : ""}</td><td class="n">${r.played}</td><td class="n hide-sm">${r.won}</td><td class="n hide-sm">${r.drawn}</td><td class="n hide-sm">${r.lost}</td><td class="n hide-sm">${r.goalsFor}–${r.goalsAgainst}</td><td class="n gd">${r.goalDifference > 0 ? `+${r.goalDifference}` : r.goalDifference}</td><td class="pts">${r.points}</td></tr>`,
  )}</tbody></table></div>
${s.complete ? "" : html`<p class="muted">Positions are provisional until every pool match has a result.</p>`}`;
}

/** Counters on a dark strip: "38 Teams", "110 Matches" (J10). */
export function counters(items: { n: number; label: string }[]): SafeHtml {
  return html`<section class="counters" aria-label="In figures"><ul>${items.map((x) => html`<li><strong>${String(x.n)}</strong><span>${x.label}</span></li>`)}</ul></section>`;
}

/**
 * "18 of 24 matches finished", with a bar per match day filled as its matches get results
 * (J10). Matches without a day share one bar at the end. Cancelled matches are not counted.
 */
export function progress(fixtures: readonly DeskFixture[]): SafeHtml | "" {
  const counted = fixtures.filter((f) => f.status !== "cancelled");
  if (counted.length === 0) return "";
  const done = (f: DeskFixture) => f.result !== null || f.status === "not-played";
  const byDay = new Map<string, DeskFixture[]>();
  for (const f of counted) {
    const day = f.placement?.date ?? f.matchDay ?? "";
    byDay.set(day, [...(byDay.get(day) ?? []), f]);
  }
  const days = [...byDay].sort(([x], [y]) => (x || "~").localeCompare(y || "~"));
  const finished = counted.filter(done).length;
  return html`<section class="progress" aria-label="Progress"><div class="wrap"><h2>${String(finished)} of ${String(counted.length)}<span>matches finished</span></h2>
<div class="days">${days.map(([day, list]) => {
    const share = Math.round((list.filter(done).length / list.length) * 100);
    const d = day ? new Date(`${day}T00:00:00Z`) : null;
    return html`<div class="day" style="flex-grow:${String(list.length)}"><div class="bar"><i style="width:${String(share)}%"></i></div>${
      d
        ? html`<b>${String(d.getUTCDate())}</b><small>${MONTHS[d.getUTCMonth()] ?? ""}</small>`
        : html`<small>Date to be set</small>`
    }</div>`;
  })}</div></div></section>`;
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
