import { html } from "../html.js";
import { paths } from "../paths.js";
import type { PublicTournament } from "../public-data.js";
import type { DeskFixture } from "@football/schemas";
import type { PublicAgeGroup } from "../public-data.js";
import {
  formatDates,
  formatMatchDay,
  inPlayOrder,
  knockoutNames,
  matchList,
  shell,
  type PageContext,
} from "./shared.js";

/**
 * Tournament home (J1): the age groups, and every team by age group, so a parent can find
 * their child's team in two taps.
 */
export function renderTournamentPage(ctx: PageContext, t: PublicTournament): string {
  const body = html`<p class="pills"><a class="pill main" href="${paths.fixtures(t.id)}">All matches and results</a></p>
${
  t.ageGroups.length === 0
    ? html`<p>Age groups have not been set up yet.</p>`
    : html`<div class="groups">${t.ageGroups.map(
        (a) => html`<section class="card group" aria-labelledby="ag-${a.id}">
<h2 id="ag-${a.id}"><a href="${paths.ageGroup(t.id, a.id)}">${a.name}</a></h2>
<p class="muted">${a.teams.length} ${a.teams.length === 1 ? "team" : "teams"} · ${a.locked ? `pools, results and the ${knockoutNames(a)}` : "draw not made yet"}</p>
${a.teams.length === 0 ? "" : html`<details><summary>Find a team</summary><ul class="plain links">${a.teams.map((tm) => html`<li><a href="${paths.team(t.id, tm.id)}">${tm.name}</a></li>`)}</ul></details>`}
</section>`,
      )}</div>`
}`;
  return shell(ctx, t, {
    title: t.name,
    description: `${formatDates(t.startDate, t.endDate)}. Fixtures, results, standings and brackets.`,
    body,
  });
}

const matchesOf = (a: PublicAgeGroup): DeskFixture[] => [
  ...a.pools.flatMap((p) => p.matches),
  ...a.brackets.flatMap((b) => b.fixtures),
];

/**
 * Every match (J1). By match day once any match has one (decision 0012 §7), each day by
 * age group, in kick-off order with each match's time and pitch once placed (decision
 * 0014); otherwise by age group and stage.
 */
export function renderFixturesPage(ctx: PageContext, t: PublicTournament): string {
  const locked = t.ageGroups.filter((a) => a.locked);
  const dated = locked.some((a) => matchesOf(a).some((f) => f.matchDay !== null));
  const days = [...new Set(locked.flatMap((a) => matchesOf(a).map((f) => f.matchDay)))].sort(
    (x, y) => (x ?? "9999-12-31").localeCompare(y ?? "9999-12-31"),
  );
  const byDay = days.map((day) => {
    const groups = locked.flatMap((a) => {
      const matches = inPlayOrder(matchesOf(a).filter((f) => f.matchDay === day));
      return matches.length === 0 ? [] : [{ a, matches }];
    });
    const id = `day-${day ?? "tbc"}`;
    return html`<section aria-labelledby="${id}">
<h2 id="${id}">${day ? formatMatchDay(day) : "Date to be confirmed"}</h2>
${groups.map(({ a, matches }) => html`<h3>${a.name}</h3>${matchList(t.id, matches, undefined, false)}`)}
</section>`;
  });
  const placed = locked.some((a) => matchesOf(a).some((f) => f.placement !== null));
  const body = html`${
    placed
      ? html`<p class="muted">Kick-off times are ${t.timeZone === "Pacific/Auckland" ? "New Zealand" : t.timeZone.replaceAll("_", " ")} time.</p>`
      : html`<p class="muted">Times and pitches have not been published yet.</p>`
  }
${
  locked.length === 0
    ? html`<p>No matches yet: the draws have not been made.</p>`
    : dated
      ? byDay
      : locked.map(
          (a) => html`<section aria-labelledby="fx-${a.id}">
<h2 id="fx-${a.id}">${a.name}</h2>
${a.pools.map((p) => html`<h3>${p.name}</h3>${matchList(t.id, p.matches)}`)}
${a.brackets.map((b) => html`<h3>${b.name}</h3>${matchList(t.id, b.fixtures)}`)}
</section>`,
        )
}`;
  return shell(ctx, t, {
    title: "Matches and results",
    description: `All matches and results at ${t.name}.`,
    crumbs: [{ label: "Matches", href: paths.fixtures(t.id) }],
    body,
  });
}
