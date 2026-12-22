import { html, type SafeHtml } from "../html.js";
import { paths } from "../paths.js";
import type { PublicTournament } from "../public-data.js";
import type { DeskFixture } from "@football/schemas";
import type { PublicAgeGroup } from "../public-data.js";
import {
  formatDates,
  formatMatchDay,
  inPlayOrder,
  knockoutNames,
  matchItem,
  matchList,
  noticesBlock,
  shell,
  type PageContext,
} from "./shared.js";

/** A key date line; in "16 Jan: Pool matches" the part before ": " is shown in bold. */
function keyDateItem(line: string): SafeHtml {
  const at = line.indexOf(": ");
  return at > 0 && at <= 40
    ? html`<li><strong>${line.slice(0, at)}</strong><span>${line.slice(at + 2)}</span></li>`
    : html`<li><span>${line}</span></li>`;
}

/** Paragraphs at blank lines; single line breaks kept. */
function paragraphs(text: string): SafeHtml[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map(
      (p) =>
        html`<p>${p.split("\n").map((line, i) => html`${i > 0 ? html`<br>` : ""}${line}`)}</p>`,
    );
}

/** A section heading with a small label above it. */
const sectionHead = (id: string, eyebrow: string, title: string) =>
  html`<div class="sec-head"><p class="eyebrow">${eyebrow}</p><h2 id="${id}">${title}</h2></div>`;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Calendar days from start to end, both included. */
const daysOf = (t: PublicTournament) =>
  Math.round((t.endDate.getTime() - t.startDate.getTime()) / 86_400_000) + 1;

/**
 * Tournament home (J1; decision 0017): a hero with the organiser's photo (and a video on
 * wide screens), the tournament in figures, About and key dates, every age group with its
 * teams so a parent finds their child's team in two taps, latest results and what is
 * coming up, the venues, and how to contact the organiser.
 */
export function renderTournamentPage(ctx: PageContext, t: PublicTournament): string {
  const info = t.info;
  const teams = t.ageGroups.reduce((n, a) => n + a.teams.length, 0);
  const all = t.ageGroups
    .filter((a) => a.locked)
    .flatMap((a) => matchesOf(a).map((f) => ({ a, f })));
  const byPlay = (xs: typeof all) => {
    const order = new Map(inPlayOrder(xs.map((x) => x.f)).map((f, i) => [f.id, i]));
    return [...xs].sort((x, y) => (order.get(x.f.id) ?? 0) - (order.get(y.f.id) ?? 0));
  };
  const latest = byPlay(all.filter((x) => x.f.result !== null))
    .reverse()
    .slice(0, 4);
  const upcoming = byPlay(
    all.filter((x) => x.f.result === null && x.f.status !== "cancelled" && x.f.placement !== null),
  ).slice(0, 4);
  const listOf = (xs: typeof all) =>
    html`<ul class="matches">${xs.map(({ a, f }) => matchItem(t.id, f, `${a.name} ${f.label}`))}</ul>`;

  const lede = [
    plural(t.ageGroups.length, "age group", "age groups"),
    plural(teams, "team", "teams"),
    ...(t.venues.length > 0 ? [t.venues.map((v) => v.name).join(", ")] : []),
  ].join(" · ");
  const hero = html`<section class="hero${info.heroImageUrl ? " has-media" : ""}" aria-label="${t.name}">
${info.heroImageUrl ? html`<img class="hero-media" src="${info.heroImageUrl}" alt="" fetchpriority="high" decoding="async" referrerpolicy="no-referrer">` : ""}
${
  info.heroVideoUrl
    ? html`<video class="hero-media hero-video" autoplay muted loop playsinline preload="none" aria-hidden="true"${info.heroImageUrl ? html` poster="${info.heroImageUrl}"` : ""}><source src="${info.heroVideoUrl}" media="(min-width: 64rem) and (prefers-reduced-motion: no-preference)"></video>`
    : ""
}
<div class="wrap hero-in"><p class="eyebrow">${formatDates(t.startDate, t.endDate)}</p><h1>${t.name}</h1><p class="lede">${lede}</p>
<p class="cta"><a class="btn primary" href="#teams">Find your team</a><a class="btn ghost" href="${paths.fixtures(t.id)}">All matches and results</a></p></div>
</section>`;

  const figures = [
    { n: t.ageGroups.length, label: t.ageGroups.length === 1 ? "Age group" : "Age groups" },
    { n: teams, label: teams === 1 ? "Team" : "Teams" },
    all.length > 0
      ? { n: all.length, label: all.length === 1 ? "Match" : "Matches" }
      : { n: t.venues.length, label: t.venues.length === 1 ? "Venue" : "Venues" },
    { n: daysOf(t), label: daysOf(t) === 1 ? "Day" : "Days" },
  ];
  const stats = html`<div class="wrap"><ul class="stats" aria-label="In figures">${figures.map((x) => html`<li><strong>${x.n}</strong><span>${x.label}</span></li>`)}</ul></div>`;

  const keyDates = (info.keyDates ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const about =
    info.about || keyDates.length > 0
      ? html`<section class="band" aria-labelledby="about-heading"><div class="wrap g2 about">
<div>${sectionHead("about-heading", "About", `About ${t.name}`)}${info.about ? paragraphs(info.about) : ""}</div>
${keyDates.length > 0 ? html`<aside class="card dates" aria-labelledby="dates-heading"><h3 id="dates-heading">Key dates</h3><ul>${keyDates.map(keyDateItem)}</ul></aside>` : ""}
</div></section>`
      : "";

  const groups = html`<section class="band alt" aria-labelledby="teams"><div class="wrap">
${sectionHead("teams", "Teams", "Age groups")}
${
  t.ageGroups.length === 0
    ? html`<p>Age groups have not been set up yet.</p>`
    : html`<div class="g4 groups n${Math.min(t.ageGroups.length, 4)}">${t.ageGroups.map(
        (a) => html`<section class="card group" aria-labelledby="ag-${a.id}">
<h3 id="ag-${a.id}"><a href="${paths.ageGroup(t.id, a.id)}">${a.name}</a></h3>
<p class="muted">${plural(a.teams.length, "team", "teams")} · ${a.locked ? `pools, results and the ${knockoutNames(a)}` : "draw not made yet"}</p>
${a.teams.length === 0 ? "" : html`<details><summary>Find a team</summary><ul class="plain links">${a.teams.map((tm) => html`<li><a href="${paths.team(t.id, tm.id)}">${tm.name}</a></li>`)}</ul></details>`}
</section>`,
      )}</div>`
}
</div></section>`;

  const matches =
    latest.length > 0 || upcoming.length > 0
      ? html`<section class="band" aria-labelledby="matches-heading"><div class="wrap">
${sectionHead("matches-heading", "Matches", "Results and what's next")}
${
  latest.length > 0 && upcoming.length > 0
    ? html`<div class="g2"><div><h3>Latest results</h3>${listOf(latest)}</div><div><h3>Coming up</h3>${listOf(upcoming)}</div></div>`
    : html`<h3>${latest.length > 0 ? "Latest results" : "Coming up"}</h3><div class="spread n${Math.max(latest.length, upcoming.length)}">${listOf(latest.length > 0 ? latest : upcoming)}</div>`
}
<p class="more"><a class="btn outline" href="${paths.fixtures(t.id)}">All matches and results</a></p>
</div></section>`
      : "";

  const venues =
    t.venues.length > 0
      ? html`<section class="band alt" aria-labelledby="venues-heading"><div class="wrap">
${sectionHead("venues-heading", "Where", t.venues.length === 1 ? "Venue" : "Venues")}
<div class="g3 n${Math.min(t.venues.length, 3)}">${t.venues.map(
          (
            v,
          ) => html`<div class="card venue"><h3>${v.name}</h3>${v.address ? html`<p>${v.address}</p>` : ""}<p class="muted">${plural(v.pitches, "pitch", "pitches")}</p>
<p><a class="map" href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(v.address ?? v.name)}" rel="noopener" aria-label="Map of ${v.name}">Open map</a></p></div>`,
        )}</div>
</div></section>`
      : "";

  const contact =
    info.contactName || info.contactEmail
      ? html`<section class="band contact" aria-labelledby="contact-heading"><div class="wrap contact-in">
<div><p class="eyebrow">Contact</p><h2 id="contact-heading">Questions about the tournament?</h2><p>${info.contactName ? html`Contact ${info.contactName}${info.contactEmail ? "" : "."}` : "Email the organiser."}</p></div>
${info.contactEmail ? html`<a class="btn primary" href="mailto:${info.contactEmail}">${info.contactEmail}</a>` : ""}
</div></section>`
      : "";

  return shell(ctx, t, {
    title: t.name,
    description: `${formatDates(t.startDate, t.endDate)}. Fixtures, results, standings and brackets.`,
    hero,
    body: html`${stats}
${t.notices.length === 0 ? "" : html`<div class="wrap">${noticesBlock(t)}</div>`}
${about}
${groups}
${matches}
${venues}
${contact}`,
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
