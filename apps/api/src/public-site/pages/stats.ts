import type { DeskFixture } from "@football/schemas";
import { html, type SafeHtml } from "../html.js";
import { paths } from "../paths.js";
import type { PublicAgeGroup, PublicGoal, PublicTournament } from "../public-data.js";
import { ageGroupMatches } from "./age-group.js";
import { crest, progress, shell, winnerOf, type PageContext } from "./shared.js";

/** A team's goals in its played matches (forfeits are not counted). */
export interface TeamGoals {
  id: string;
  name: string;
  played: number;
  goalsFor: number;
  goalsAgainst: number;
}

/** A player's goals in an age group (J13): own goals and unknown scorers are not counted. */
export interface Scorer {
  playerId: string;
  name: string;
  shirtNumber: number | null;
  teamId: string;
  teamName: string;
  goals: number;
}

const played = (f: DeskFixture) => f.result?.outcome === "PLAYED";

/** Goals for and against each team over its played matches, most goals first. */
export function teamGoals(a: PublicAgeGroup): TeamGoals[] {
  const by = new Map<string, TeamGoals>();
  const add = (id: string | null, name: string, gf: number, ga: number) => {
    if (!id) return;
    const row = by.get(id) ?? { id, name, played: 0, goalsFor: 0, goalsAgainst: 0 };
    row.played += 1;
    row.goalsFor += gf;
    row.goalsAgainst += ga;
    by.set(id, row);
  };
  for (const f of ageGroupMatches(a)) {
    if (!played(f) || !f.result) continue;
    add(f.home.id, f.home.name, f.result.homeGoals, f.result.awayGoals);
    add(f.away.id, f.away.name, f.result.awayGoals, f.result.homeGoals);
  }
  return [...by.values()].sort(
    (x, y) =>
      y.goalsFor - x.goalsFor || x.goalsAgainst - y.goalsAgainst || x.name.localeCompare(y.name),
  );
}

/** Top scorers in an age group, most goals first; empty unless scorers are public. */
export function scorers(t: PublicTournament, a: PublicAgeGroup): Scorer[] {
  const teamNames = new Map(a.teams.map((tm) => [tm.id, tm.name] as const));
  const by = new Map<string, Scorer>();
  for (const f of ageGroupMatches(a)) {
    for (const g of t.goals.get(f.id) ?? []) {
      if (!g.player) continue;
      const row = by.get(g.player.id) ?? {
        playerId: g.player.id,
        name: g.player.name,
        shirtNumber: g.player.shirtNumber,
        teamId: g.player.teamId,
        teamName: teamNames.get(g.player.teamId) ?? "",
        goals: 0,
      };
      row.goals += 1;
      by.set(g.player.id, row);
    }
  }
  return [...by.values()].sort((x, y) => y.goals - x.goals || x.name.localeCompare(y.name));
}

/** Everyone level at the top by `score` (highest first); empty when nobody has played. */
function leaders<T>(rows: readonly T[], score: (r: T) => number): T[] {
  if (rows.length === 0) return [];
  const best = Math.max(...rows.map(score));
  return rows.filter((r) => score(r) === best);
}

/** One computed award (decision 0019 §6): never typed in, always from results. */
export interface Award {
  title: string;
  /** Who holds it; several when level. */
  winners: { name: string; href: string | null; teamId: string | null; detail?: string }[];
}

/**
 * An age group's awards: the final placings (champions, runners-up, third), every other
 * knockout's winner, group winners once a group is complete, the most goals, the best
 * defence, and the top scorer when scorers are public.
 */
export function awards(t: PublicTournament, a: PublicAgeGroup): Award[] {
  const team = (id: string, name: string, detail?: string) => ({
    name,
    href: paths.team(t.id, id),
    teamId: id,
    ...(detail ? { detail } : {}),
  });
  const list: Award[] = [];
  const titles = ["Champions", "Runners-up", "Third place"];
  for (const p of a.placings.slice(0, 3)) {
    const title = titles[p.position - 1];
    if (p.team && title) list.push({ title, winners: [team(p.team.id, p.team.name)] });
  }
  for (const b of a.brackets.slice(a.placings.length > 0 ? 1 : 0)) {
    const final = b.fixtures.find((f) => /\bfinal$/i.test(f.label) && !/semi/i.test(f.label));
    const w = final ? winnerOf(final) : null;
    const side = final && w ? (w === "HOME" ? final.home : final.away) : null;
    if (side?.id) list.push({ title: `${b.name} winner`, winners: [team(side.id, side.name)] });
  }
  if (a.standingsPublic) {
    for (const p of a.pools) {
      const top = p.standings.rows.filter((r) => r.position === 1);
      if (p.standings.complete && top.length === 1 && top[0]) {
        list.push({
          title: `${p.name} winner`,
          winners: [team(top[0].team.id, top[0].team.name)],
        });
      }
    }
  }
  const goals = teamGoals(a);
  const most = leaders(goals, (r) => r.goalsFor);
  if (most.length > 0 && (most[0]?.goalsFor ?? 0) > 0) {
    list.push({
      title: "Most goals scored",
      winners: most.map((r) => team(r.id, r.name, `${r.goalsFor} in ${r.played}`)),
    });
  }
  const defence = leaders(goals, (r) => -r.goalsAgainst / r.played);
  if (defence.length > 0) {
    list.push({
      title: "Best defence",
      winners: defence.map((r) => team(r.id, r.name, `${r.goalsAgainst} conceded in ${r.played}`)),
    });
  }
  const top = leaders(scorers(t, a), (s) => s.goals);
  if (top.length > 0) {
    list.push({
      title: "Top scorer",
      winners: top.map((s) => ({
        name: s.name,
        href: paths.team(t.id, s.teamId),
        teamId: s.teamId,
        detail: `${s.teamName}, ${s.goals} ${s.goals === 1 ? "goal" : "goals"}`,
      })),
    });
  }
  return list;
}

/** Awards as cards: the title, then each holder with their badge. */
export function awardCards(t: PublicTournament, list: readonly Award[]): SafeHtml | "" {
  if (list.length === 0) return "";
  return html`<ul class="awards">${list.map(
    (aw) =>
      html`<li><p class="aw">${aw.title}</p>${aw.winners.map(
        (w) =>
          html`<p class="who">${crest(t, w.teamId)}<span>${w.href ? html`<a href="${w.href}">${w.name}</a>` : w.name}${w.detail ? html`<small>${w.detail}</small>` : ""}</span></p>`,
      )}</li>`,
  )}</ul>`;
}

/** A goal in words for a match or team page: "Ari Example (7)", "Own goal", "Unknown". */
export function goalWho(g: PublicGoal): string {
  if (g.kind === "OWN_GOAL") return "Own goal";
  if (!g.player) return "Scorer not known";
  return g.player.shirtNumber === null
    ? g.player.name
    : `${g.player.name} (${g.player.shirtNumber})`;
}

/** Names with their count: ["Ari Example (7) 2", "Own goal"], in first-goal order. */
export function groupedGoals(goals: readonly PublicGoal[]): { who: string; n: number }[] {
  const out: { who: string; n: number }[] = [];
  for (const g of goals) {
    const who = goalWho(g);
    const row = out.find((x) => x.who === who);
    if (row) row.n += 1;
    else out.push({ who, n: 1 });
  }
  return out;
}

/**
 * The statistics page (J13; decision 0019): per age group, its awards, goals for and
 * against by team, and the top scorers when the tournament shows scorers publicly.
 */
export function renderStatsPage(ctx: PageContext, t: PublicTournament): string {
  const locked = t.ageGroups.filter((a) => a.locked);
  const sections = locked.map((a) => {
    const goals = teamGoals(a);
    const top = scorers(t, a).slice(0, 10);
    const done = ageGroupMatches(a).every(
      (f) => f.result !== null || f.status === "cancelled" || f.status === "not-played",
    );
    const list = awards(t, a);
    const id = `stats-${a.id}`;
    return html`<section aria-labelledby="${id}"><h2 id="${id}"><a href="${paths.ageGroup(t.id, a.id)}">${a.name}</a></h2>
${
  list.length > 0
    ? html`<h3>${done ? "Awards" : "Leaders so far"}</h3>${awardCards(t, list)}${done ? "" : html`<p class="muted">Awards are final once every match is played.</p>`}`
    : html`<p class="muted">No results yet.</p>`
}
${
  top.length > 0
    ? html`<h3>Top scorers</h3><div class="table"><table aria-label="${a.name} top scorers"><thead><tr><th class="pos" scope="col">#</th><th class="grp" scope="col">Player</th><th class="hide-sm" scope="col">Team</th><th class="pts" scope="col">Goals</th></tr></thead><tbody>${top.map(
        (s, i) =>
          html`<tr><td class="pos">${String(i + 1)}</td><td class="tm">${s.name}${s.shirtNumber === null ? "" : html` <span class="muted">${String(s.shirtNumber)}</span>`}</td><td class="hide-sm"><a href="${paths.team(t.id, s.teamId)}">${s.teamName}</a></td><td class="pts">${String(s.goals)}</td></tr>`,
      )}</tbody></table></div>`
    : ""
}
${
  goals.length > 0
    ? html`<h3>Goals by team</h3><div class="table"><table aria-label="${a.name} goals by team"><thead><tr><th class="grp" colspan="2" scope="col">Team</th><th class="n" scope="col">P</th><th class="n" scope="col">For</th><th class="n" scope="col">Against</th><th class="pts" scope="col">Per match</th></tr></thead><tbody>${goals.map(
        (g) =>
          html`<tr><td style="padding:0;width:2.4rem">${crest(t, g.id)}</td><td class="tm"><a href="${paths.team(t.id, g.id)}">${g.name}</a></td><td class="n">${String(g.played)}</td><td class="n">${String(g.goalsFor)}</td><td class="n">${String(g.goalsAgainst)}</td><td class="pts">${(g.goalsFor / g.played).toFixed(1)}</td></tr>`,
      )}</tbody></table></div>`
    : ""
}
</section>`;
  });
  return shell(ctx, t, {
    title: "Statistics",
    subtitle: "Awards, goals and scorers",
    strip: progress(locked.flatMap(ageGroupMatches)),
    description: `Awards and goal statistics at ${t.name}.`,
    crumbs: [{ label: "Statistics", href: paths.stats(t.id) }],
    body: html`<div class="narrow">${
      locked.length === 0 ? html`<p>No matches yet: the draws have not been made.</p>` : sections
    }${
      t.info.showScorers ? "" : html`<p class="muted">Goal scorers are not shown on this site.</p>`
    }</div>`,
  });
}
