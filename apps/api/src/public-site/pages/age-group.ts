import type { DeskFixture } from "@football/schemas";
import { html, type SafeHtml } from "../html.js";
import { paths } from "../paths.js";
import type { PublicAgeGroup, PublicPool, PublicTournament } from "../public-data.js";
import {
  inPlayOrder,
  knockoutNames,
  matchList,
  ordinal,
  progress,
  shell,
  standingsTable,
  type PageContext,
} from "./shared.js";

/** Every match of an age group: its groups', then its knockouts'. */
export const ageGroupMatches = (a: PublicAgeGroup): DeskFixture[] => [
  ...a.pools.flatMap((p) => p.matches),
  ...a.brackets.flatMap((b) => b.fixtures),
];

/** Links to the knockouts, as the page head's pills. */
const stageLinks = (t: PublicTournament, a: PublicAgeGroup) =>
  a.brackets.length === 0
    ? ""
    : html`<nav class="headpills" aria-label="Knockouts">${a.brackets.map((b) => html`<a href="${paths.bracket(t.id, a.id, b.bracket)}">${b.name}</a>`)}</nav>`;

/** A pool as a table when standings are public, otherwise its teams in draw order (J6). */
function poolSummary(t: PublicTournament, a: PublicAgeGroup, pool: PublicPool): SafeHtml {
  return a.standingsPublic
    ? standingsTable(t, pool.standings, undefined, paths.pool(t.id, a.id, pool.id))
    : html`<ul class="plain links narrow">${pool.teams.map((tm) => html`<li><a href="${paths.team(t.id, tm.id)}">${tm.name}</a></li>`)}</ul>`;
}

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const ROUNDS = [
  { name: "Quarter-finals", match: (f: DeskFixture) => /QF\d$/.test(f.label) },
  { name: "Semi-finals", match: (f: DeskFixture) => /SF\d$|semi \d$/.test(f.label) },
  { name: "Final and placings", match: (f: DeskFixture) => /final$|place$/.test(f.label) },
];

/**
 * Age group (J1, J10): the page head with links to its knockouts, progress by day, each
 * group's table, the latest results and what is next, and final placings once known.
 */
export function renderAgeGroupPage(
  ctx: PageContext,
  t: PublicTournament,
  a: PublicAgeGroup,
): string {
  const placed = a.placings.filter((p) => p.team);
  const all = inPlayOrder(ageGroupMatches(a));
  const latest = all
    .filter((f) => f.result !== null)
    .slice(-4)
    .reverse();
  const upcoming = all
    .filter((f) => f.result === null && f.status !== "cancelled" && f.home.id && f.away.id)
    .slice(0, 4);
  const body = !a.locked
    ? html`<div class="narrow"><p>The draw has not been made yet.</p>
<h2>Teams</h2><ul class="plain links">${a.teams.map((tm) => html`<li><a href="${paths.team(t.id, tm.id)}">${tm.name}</a></li>`)}</ul></div>`
    : html`<div class="narrow">${a.pools.map((p) =>
        a.standingsPublic
          ? html`<section class="grp-sec" aria-label="${p.name}">${poolSummary(t, a, p)}</section>`
          : html`<section aria-labelledby="pool-${p.id}"><h2 id="pool-${p.id}"><a href="${paths.pool(t.id, a.id, p.id)}">${p.name}</a></h2>${poolSummary(t, a, p)}</section>`,
      )}</div>
${latest.length > 0 ? html`<h2>Latest results</h2>${matchList(t, latest)}` : ""}
${upcoming.length > 0 ? html`<h2>Coming up</h2>${matchList(t, upcoming)}` : ""}
${
  placed.length > 0
    ? html`<div class="narrow"><h2>Final placings</h2><ol class="placings">${a.placings.map(
        (p) =>
          html`<li><span class="pos">${ordinal(p.position)}</span><span>${p.team ? html`<a href="${paths.team(t.id, p.team.id)}">${p.team.name}</a>` : html`<span class="ph">not decided yet</span>`}</span></li>`,
      )}</ol></div>`
    : ""
}
${a.brackets.length > 0 ? html`<div class="stages card"><p>Next stages</p>${a.brackets.map((b) => html`<a href="${paths.bracket(t.id, a.id, b.bracket)}">${b.name}</a>`)}</div>` : ""}`;
  return shell(ctx, t, {
    title: a.name,
    subtitle: a.locked ? `Pools and the ${knockoutNames(a)}` : "Draw not made yet",
    head: stageLinks(t, a),
    strip: a.locked ? progress(all) : undefined,
    description: `${a.name} at ${t.name}: pools, results${a.standingsPublic ? ", standings" : ""} and the ${knockoutNames(a)}.`,
    crumbs: [{ label: a.name, href: paths.ageGroup(t.id, a.id) }],
    body,
  });
}

/** One pool (J1, J2): its table (when public) and its matches. */
export function renderPoolPage(
  ctx: PageContext,
  t: PublicTournament,
  a: PublicAgeGroup,
  pool: PublicPool,
): string {
  const body = html`<div class="narrow">${poolSummary(t, a, pool)}</div>
<h2>Matches</h2>${matchList(t, inPlayOrder(pool.matches), (f) => f.label.replace(`${pool.name}, `, "").replace(/^r/, "R"))}`;
  return shell(ctx, t, {
    title: `${a.name} ${pool.name}`,
    subtitle: "Group play",
    strip: progress(pool.matches),
    description: `${a.name} ${pool.name} at ${t.name}: ${pool.teams.map((tm) => tm.name).join(", ")}.`,
    crumbs: [
      { label: a.name, href: paths.ageGroup(t.id, a.id) },
      { label: `${pool.name}`, href: paths.pool(t.id, a.id, pool.id) },
    ],
    body,
  });
}

/** The Cup, the Plate or the final (J1, J2), round by round, with placeholders until teams are known. */
export function renderBracketPage(
  ctx: PageContext,
  t: PublicTournament,
  a: PublicAgeGroup,
  which: string,
): string | null {
  // "cup" was the address of a one-group age group's final before stages had names.
  const b =
    a.brackets.find((x) => x.bracket === which) ??
    (which === "cup" && a.brackets.length === 1 ? a.brackets[0] : undefined);
  if (!b) return null;
  // Quarter-finals are laid out round by round; anything else is a plain list.
  const body = !b.fixtures.some((f) => /QF\d$/.test(f.label))
    ? matchList(t, b.fixtures)
    : html`<div class="cols">${ROUNDS.map(
        (r) =>
          html`<section aria-label="${r.name}"><h2>${r.name}</h2>${matchList(t, b.fixtures.filter(r.match), (f) => capitalise(f.label.replace(`${b.name} `, "")))}</section>`,
      )}</div>`;
  return shell(ctx, t, {
    title: `${a.name} ${b.name}`,
    subtitle: "Knockout",
    head: stageLinks(t, a),
    strip: progress(b.fixtures),
    description: `${a.name} ${b.name} at ${t.name}.`,
    crumbs: [
      { label: a.name, href: paths.ageGroup(t.id, a.id) },
      { label: b.name, href: paths.bracket(t.id, a.id, b.bracket) },
    ],
    body,
  });
}
