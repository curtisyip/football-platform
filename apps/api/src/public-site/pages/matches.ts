import { groupedGoals } from "./stats.js";
import type { DeskFixture } from "@football/schemas";
import { html, type SafeHtml } from "../html.js";
import { paths } from "../paths.js";
import type { PublicAgeGroup, PublicTournament } from "../public-data.js";
import { ageGroupMatches } from "./age-group.js";
import {
  bigCrest,
  crest,
  formatMatchDay,
  inPlayOrder,
  movedNote,
  pitchName,
  progress,
  resultNote,
  shell,
  winnerOf,
  type PageContext,
} from "./shared.js";

/** A match with its age group, for pages that list several age groups. */
interface Listed {
  a: PublicAgeGroup;
  f: DeskFixture;
}

/** Every match of every age group whose draw is locked, in play order. */
function allMatches(t: PublicTournament): Listed[] {
  const listed = t.ageGroups
    .filter((a) => a.locked)
    .flatMap((a) => ageGroupMatches(a).map((f) => ({ a, f })));
  const order = new Map(inPlayOrder(listed.map((x) => x.f)).map((f, i) => [f.id, i]));
  return listed.sort((x, y) => (order.get(x.f.id) ?? 0) - (order.get(y.f.id) ?? 0));
}

const dayOf = (f: DeskFixture) => f.placement?.date ?? f.matchDay;

/** The filters a matches page was asked for; anything unknown is ignored. */
export interface MatchFilters {
  day?: string;
  ageGroup?: string;
  pitch?: string;
}

const option = (value: string, label: string, chosen: string | undefined) =>
  html`<option value="${value}"${value === (chosen ?? "") ? html` selected` : ""}>${label}</option>`;

/** "Live", "Finished", "Postponed" and the like: a word for the match's state. */
function stateWord(f: DeskFixture): string | null {
  switch (f.status) {
    case "in-progress":
      return "Live";
    case "finished":
      return "Finished";
    case "not-played":
      return "Not played";
    case "postponed":
      return "Postponed";
    case "cancelled":
      return "Cancelled";
    default:
      return f.result ? "Finished" : null;
  }
}

/** One row of the matches table; on phones it folds into two lines (J10). */
function row(t: PublicTournament, { a, f }: Listed): SafeHtml {
  const winner = winnerOf(f);
  const team = (which: "HOME" | "AWAY") => {
    const side = which === "HOME" ? f.home : f.away;
    const name =
      side.id === null
        ? html`<span class="ph">${side.name}</span>`
        : html`<a href="${paths.team(t.id, side.id)}">${side.name}</a>`;
    return html`<td class="${which === "HOME" ? "h" : "w"}${winner === which ? " win" : ""}"><div class="t">${crest(t, side.id)}<span>${name}</span></div></td>`;
  };
  const score = f.result
    ? `${f.result.homeGoals} – ${f.result.awayGoals}`
    : f.status === "postponed" || f.status === "cancelled"
      ? (stateWord(f) ?? "v")
      : "v";
  const note = resultNote(f);
  const moved = movedNote(f);
  return html`<tr data-teams="${f.home.id ?? ""} ${f.away.id ?? ""}"${f.status === "in-progress" ? html` class="live"` : ""}><td class="no">${a.name}-${String(f.sequence)}</td><td class="tm">${f.placement?.time ?? ""}</td><td class="pi">${pitchName(f) ?? ""}</td><td class="lb">${a.name} · ${f.label}${note ? html`<small>${note}</small>` : ""}${moved ? html`<small>${moved}</small>` : ""}</td>${team("HOME")}<td class="sc"><a href="${paths.match(t.id, f.id)}" aria-label="${a.name} ${f.label}, ${f.home.name} v ${f.away.name}">${score}</a></td>${team("AWAY")}</tr>`;
}

/**
 * Every match as a table (J1, J10), filtered by day, age group and pitch with a plain
 * form (no JavaScript, N2). One table per match day, in kick-off order. Each score links
 * to the match page.
 */
export function renderFixturesPage(
  ctx: PageContext,
  t: PublicTournament,
  filters: MatchFilters = {},
): string {
  const all = allMatches(t);
  const days = [...new Set(all.map((x) => dayOf(x.f) ?? ""))].sort((x, y) =>
    (x || "~").localeCompare(y || "~"),
  );
  const pitches = [
    ...new Map(
      all.flatMap((x) =>
        x.f.placement
          ? [
              [
                x.f.placement.pitchId,
                `${x.f.placement.venueName} · ${pitchName(x.f) ?? x.f.placement.pitchName}`,
              ] as const,
            ]
          : [],
      ),
    ),
  ].sort((x, y) => x[1].localeCompare(y[1], "en-NZ", { numeric: true }));
  const shown = all.filter(
    (x) =>
      (!filters.day || (dayOf(x.f) ?? "none") === filters.day) &&
      (!filters.ageGroup || x.a.id === filters.ageGroup) &&
      (!filters.pitch || x.f.placement?.pitchId === filters.pitch),
  );
  const filtered = Boolean(filters.day || filters.ageGroup || filters.pitch);
  const placed = all.some((x) => x.f.placement !== null);

  const form = html`<form class="filters" method="get" action="${paths.fixtures(t.id)}" aria-label="Filter matches">
<label>Day<select name="day">${option("", "All days", filters.day)}${days.map((d) => option(d || "none", d ? formatMatchDay(d) : "Date to be confirmed", filters.day))}</select></label>
<label>Age group<select name="ageGroup">${option("", "All age groups", filters.ageGroup)}${t.ageGroups.filter((a) => a.locked).map((a) => option(a.id, a.name, filters.ageGroup))}</select></label>
${pitches.length > 0 ? html`<label>Pitch<select name="pitch">${option("", "All pitches", filters.pitch)}${pitches.map(([id, name]) => option(id, name, filters.pitch))}</select></label>` : ""}
<label class="mine-only-label" hidden><input type="checkbox" id="mine-only"> My teams only</label>
<button type="submit">Show</button>${filtered ? html` <a class="clear" href="${paths.fixtures(t.id)}">Show all</a>` : ""}
</form>`;

  const tables = days
    .map((day) => ({ day, rows: shown.filter((x) => (dayOf(x.f) ?? "") === day) }))
    .filter((d) => d.rows.length > 0)
    .map(({ day, rows }) => {
      const id = `day-${day || "tbc"}`;
      return html`<section aria-labelledby="${id}"><h2 id="${id}">${day ? formatMatchDay(day) : "Date to be confirmed"}</h2>
<div class="games"><table aria-labelledby="${id}"><thead><tr><th class="no">No.</th><th class="tm">Time</th><th class="pi">Pitch</th><th class="lb">Match</th><th class="h">Home</th><th class="sc">Score</th><th class="w">Away</th></tr></thead>
<tbody>${rows.map((x) => row(t, x))}</tbody></table></div></section>`;
    });

  const body = html`${searchForm(t)}${form}
${
  placed
    ? html`<p class="muted">Kick-off times are ${t.timeZone === "Pacific/Auckland" ? "New Zealand" : t.timeZone.replaceAll("_", " ")} time.</p>`
    : html`<p class="muted">Times and pitches have not been published yet.</p>`
}
${
  all.length === 0
    ? html`<p>No matches yet: the draws have not been made.</p>`
    : shown.length === 0
      ? html`<p>No matches match these filters.</p>`
      : tables
}`;
  return shell(ctx, t, {
    title: "Matches and results",
    subtitle: filtered
      ? `Showing ${shown.length} of ${all.length} matches`
      : `${all.length} ${all.length === 1 ? "match" : "matches"}`,
    strip: progress(all.map((x) => x.f)),
    description: `All matches and results at ${t.name}.`,
    crumbs: [{ label: "Matches", href: paths.fixtures(t.id) }],
    body,
  });
}

/**
 * One match (J10; decision 0019): both teams with their badges, the score or the kick-off,
 * the state, where it is played, notes and notices, and the previous and next match of
 * its age group.
 */
export function renderMatchPage(
  ctx: PageContext,
  t: PublicTournament,
  matchId: string,
): string | null {
  const all = allMatches(t);
  const at = all.findIndex((x) => x.f.id === matchId);
  const found = all[at];
  if (!found) return null;
  const { a, f } = found;
  const ofGroup = all.filter((x) => x.a.id === a.id);
  const i = ofGroup.findIndex((x) => x.f.id === f.id);
  const prev = ofGroup[i - 1];
  const next = ofGroup[i + 1];
  const winner = winnerOf(f);
  const side = (which: "HOME" | "AWAY") => {
    const s = which === "HOME" ? f.home : f.away;
    const badge = bigCrest(t, s.id);
    return s.id === null
      ? html`<div class="bt">${badge}<span class="ph">${s.name}</span></div>`
      : html`<a class="bt${winner === which ? " win" : ""}" href="${paths.team(t.id, s.id)}">${badge}<span>${s.name}</span></a>`;
  };
  const day = dayOf(f);
  const state = stateWord(f);
  const head = html`<div class="board">${side("HOME")}<div class="bs"><p class="big">${f.result ? html`${String(f.result.homeGoals)}<span>–</span>${String(f.result.awayGoals)}` : "v"}</p>
<p class="when">${f.placement ? html`<b>${f.placement.time}</b>` : ""}${day ? formatMatchDay(day) : "Date to be confirmed"}</p>${state ? html`<p class="state ${f.status}">${state}</p>` : ""}</div>${side("AWAY")}</div>
${f.placement ? html`<p class="where">${pitchName(f)}, ${f.placement.venueName}</p>` : ""}
<nav class="headpills" aria-label="Other matches">${prev ? html`<a class="ghost" href="${paths.match(t.id, prev.f.id)}">← Previous match</a>` : ""}${next ? html`<a class="ghost" href="${paths.match(t.id, next.f.id)}">Next match →</a>` : ""}</nav>`;
  const note = resultNote(f);
  const pool = a.pools.find((p) => p.matches.some((m) => m.id === f.id));
  const bracket = a.brackets.find((b) => b.fixtures.some((m) => m.id === f.id));
  const body = html`<div class="narrow">
${note ? html`<p class="card"><strong>${note}</strong></p>` : ""}
${f.notices.map((n) => html`<div class="notice"><strong>Notice</strong> <span class="muted">${formatMatchDay(n.atLocal.date)} ${n.atLocal.time}</span><br>${n.text}</div>`)}
${scorerList(t, f)}
<h2>Match details</h2>
<ul class="plain links">
<li><a href="${paths.ageGroup(t.id, a.id)}">${a.name}</a></li>
${pool ? html`<li><a href="${paths.pool(t.id, a.id, pool.id)}">${pool.name}</a></li>` : ""}
${bracket ? html`<li><a href="${paths.bracket(t.id, a.id, bracket.bracket)}">${bracket.name}</a></li>` : ""}
<li><a href="${paths.fixtures(t.id)}?ageGroup=${a.id}">All ${a.name} matches</a></li>
</ul>
<p class="muted">Match ${a.name}-${String(f.sequence)}.</p>
</div>`;
  return shell(ctx, t, {
    title: `${a.name} ${f.label}`,
    subtitle: `${f.home.name} v ${f.away.name}`,
    head,
    description: f.result
      ? `${f.home.name} ${f.result.homeGoals}–${f.result.awayGoals} ${f.away.name}, ${a.name} ${f.label}.`
      : `${f.home.name} v ${f.away.name}, ${a.name} ${f.label}.`,
    crumbs: [
      { label: a.name, href: paths.ageGroup(t.id, a.id) },
      { label: f.label, href: paths.match(t.id, f.id) },
    ],
    body,
  });
}

/** The match's scorers side by side (J13), when the tournament shows them publicly. */
function scorerList(t: PublicTournament, f: DeskFixture): SafeHtml | "" {
  const goals = t.goals.get(f.id) ?? [];
  if (goals.length === 0) return "";
  const side = (s: "HOME" | "AWAY") =>
    groupedGoals(goals.filter((g) => g.side === s)).map(
      (g) =>
        html`<li class="${s === "HOME" ? "h" : "a"}">${g.who}${g.n > 1 ? html`<span class="n">×${String(g.n)}</span>` : ""}</li>`,
    );
  const home = side("HOME");
  const away = side("AWAY");
  const rows = Math.max(home.length, away.length);
  return html`<h2>Goals</h2><ul class="goals" aria-label="Goal scorers">${Array.from(
    { length: rows },
    (_, i) => html`${home[i] ?? html`<li class="h"></li>`}${away[i] ?? html`<li class="a"></li>`}`,
  )}</ul>`;
}

/** The search box: teams, clubs, age groups and pitches (J10). A plain GET form. */
export function searchForm(t: PublicTournament, q = ""): SafeHtml {
  return html`<form class="search" method="get" action="${paths.search(t.id)}" role="search"><input type="search" name="q" value="${q}" placeholder="Team, club or pitch" aria-label="Search teams, clubs and pitches" maxlength="80"><button type="submit">Search</button></form>`;
}

/** Lower case without accents, so "te atatu" finds "Te Atatū". */
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Search results (J10): teams by team or club name, age groups, and pitches or venues. */
export function renderSearchPage(ctx: PageContext, t: PublicTournament, query: string): string {
  const q = query.trim().slice(0, 80);
  const needle = fold(q);
  const ok = needle.length >= 2;
  const teams = ok
    ? t.ageGroups.flatMap((a) =>
        a.teams
          .filter((tm) => fold(tm.name).includes(needle) || fold(tm.clubName).includes(needle))
          .map((tm) => ({ a, tm })),
      )
    : [];
  const groups = ok ? t.ageGroups.filter((a) => fold(a.name).includes(needle)) : [];
  const pitches = ok
    ? [
        ...new Map(
          allMatches(t).flatMap(({ f }) =>
            f.placement &&
            (fold(f.placement.pitchName).includes(needle) ||
              fold(f.placement.venueName).includes(needle))
              ? [[f.placement.pitchId, `${f.placement.venueName} · ${pitchName(f)}`] as const]
              : [],
          ),
        ),
      ]
    : [];
  const total = teams.length + groups.length + pitches.length;
  const body = html`<div class="narrow">${searchForm(t, q)}
${
  !ok
    ? html`<p class="muted">Type at least two letters of a team, club or pitch.</p>`
    : total === 0
      ? html`<p>Nothing found for “${q}”.</p>`
      : html`${teams.length > 0 ? html`<h2>Teams</h2><ul class="plain links">${teams.map(({ a, tm }) => html`<li><a href="${paths.team(t.id, tm.id)}">${tm.name} <span class="muted">${a.name} · ${tm.clubName}</span></a></li>`)}</ul>` : ""}
${groups.length > 0 ? html`<h2>Age groups</h2><ul class="plain links">${groups.map((a) => html`<li><a href="${paths.ageGroup(t.id, a.id)}">${a.name}</a></li>`)}</ul>` : ""}
${pitches.length > 0 ? html`<h2>Pitches</h2><ul class="plain links">${pitches.map(([id, name]) => html`<li><a href="${paths.fixtures(t.id)}?pitch=${id}">${name}</a></li>`)}</ul>` : ""}`
}</div>`;
  return shell(ctx, t, {
    title: "Search",
    subtitle: ok
      ? `${total} ${total === 1 ? "result" : "results"} for “${q}”`
      : "Teams, clubs and pitches",
    description: `Find a team at ${t.name}.`,
    crumbs: [{ label: "Search", href: paths.search(t.id) }],
    body,
  });
}
