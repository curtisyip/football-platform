import { groupedGoals } from "./stats.js";
import type { DeskFixture } from "@football/schemas";
import { html, type SafeHtml } from "../html.js";
import { paths } from "../paths.js";
import type { PublicAgeGroup, PublicTeam, PublicTournament } from "../public-data.js";
import {
  bigCrest,
  formatMatchDay,
  inPlayOrder,
  pitchName,
  knockoutNames,
  matchItem,
  matchList,
  ordinal,
  shell,
  standingsTable,
  type PageContext,
} from "./shared.js";

const involves = (f: DeskFixture, teamId: string) => f.home.id === teamId || f.away.id === teamId;

/** W, D or L from the team's side of a played match; a shoot-out leaves it a draw. */
function outcome(f: DeskFixture, teamId: string): "W" | "D" | "L" | null {
  if (!f.result) return null;
  const [mine, theirs] =
    f.home.id === teamId
      ? [f.result.homeGoals, f.result.awayGoals]
      : [f.result.awayGoals, f.result.homeGoals];
  return mine > theirs ? "W" : mine < theirs ? "L" : "D";
}

/** The team's record and form guide (J10): wins, draws, losses and the last five results. */
function record(played: readonly DeskFixture[], teamId: string): SafeHtml | "" {
  const results = played.map((f) => outcome(f, teamId)).filter((o) => o !== null);
  if (results.length === 0) return "";
  const count = (o: string) => String(results.filter((r) => r === o).length);
  const words = { W: "Won", D: "Drew", L: "Lost" } as const;
  return html`<div class="record"><dl><div><dt>Won</dt><dd>${count("W")}</dd></div><div><dt>Drew</dt><dd>${count("D")}</dd></div><div><dt>Lost</dt><dd>${count("L")}</dd></div></dl>
<div><p class="sub" style="margin:0 0 .3rem;font-size:.7rem;font-weight:800;letter-spacing:.12em;color:var(--accent)">FORM</p><p class="form" aria-label="Form, oldest first: ${results.map((r) => words[r]).join(", ")}">${results.slice(-5).map((r) => html`<b class="${r}" aria-hidden="true">${r}</b>`)}</p></div></div>`;
}

/** "v Lakeside" from the team's side of a match. */
function opponentOf(f: DeskFixture, teamId: string): string {
  return `v ${f.home.id === teamId ? f.away.name : f.home.name}`;
}

/**
 * A team page (J3): the next match first, then pool matches and results, the pool
 * position (when standings are public, J6), and the bracket path with placeholders.
 */
export function renderTeamPage(
  ctx: PageContext,
  t: PublicTournament,
  a: PublicAgeGroup,
  team: PublicTeam,
): string {
  const pool = a.pools.find((p) => p.id === team.poolId);
  const poolMatches = inPlayOrder(pool?.matches.filter((f) => involves(f, team.id)) ?? []);
  const knockouts = a.brackets.flatMap((b) => b.fixtures).filter((f) => involves(f, team.id));
  // A cancelled match is not "next" (decision 0015); a postponed one still is.
  const next = inPlayOrder([...poolMatches, ...knockouts]).find(
    (f) => f.result === null && f.status !== "cancelled",
  );
  const row = pool?.standings.rows.find((r) => r.team.id === team.id);
  const placing = a.placings.find((p) => p.team?.id === team.id);
  const routes = a.routes.filter((r) => r.poolId === team.poolId);
  const poolDone = pool?.standings.complete ?? false;

  const nextCard = !a.locked
    ? html`<p>The draw has not been made yet.</p>`
    : next
      ? html`<section class="card next" aria-labelledby="next-heading"><h2 id="next-heading" style="margin-top:0">Next match</h2>
<p><strong>${next.label}</strong><br>${opponentOf(next, team.id)}<br>${
          next.placement
            ? html`${formatMatchDay(next.placement.date)}, ${next.placement.time}<br>${pitchName(next)}, ${next.placement.venueName}`
            : next.status === "postponed"
              ? html`<span class="badge">Postponed</span> <span class="muted">New time to be confirmed</span>`
              : html`${next.matchDay ? html`${formatMatchDay(next.matchDay)}<br>` : ""}<span class="muted">Time and pitch to be confirmed</span>`
        }${next.status === "in-progress" ? html`<br><span class="badge">In progress</span>` : ""}</p></section>`
      : placing
        ? html`<section class="card next"><p style="margin:0">Finished <strong>${ordinal(placing.position)}</strong> in ${a.name}.</p></section>`
        : html`<section class="card next"><p style="margin:0">The next match depends on other results. See the path below.</p></section>`;

  const position =
    a.standingsPublic && row && pool
      ? html`<h2>${pool.name}</h2><p>${row.tied ? "Level " : ""}${ordinal(row.position)} with ${row.points} ${row.points === 1 ? "point" : "points"}${poolDone ? "" : " so far"}.</p>${standingsTable(t, pool.standings, team.id)}`
      : "";

  const path =
    knockouts.length > 0
      ? html`<h2>${knockoutNames(a)}</h2>${matchList(t, knockouts)}`
      : pool && !poolDone && routes.length > 0
        ? html`<h2>Where they could go</h2><ul class="plain">${routes.map(
            (r) =>
              html`<li>Finish ${ordinal(r.position)} in ${pool.name}: <a href="${paths.bracket(t.id, a.id, r.bracket)}">${r.label}</a> v ${r.opponentKnown ? r.opponent : html`<span class="ph">${r.opponent}</span>`}</li>`,
          )}</ul>`
        : "";

  const description = next
    ? `Next: ${next.label} ${opponentOf(next, team.id)}.`
    : `${team.name} at ${t.name}.`;
  const played = inPlayOrder([...poolMatches, ...knockouts]).filter((f) => f.result !== null);
  // Shown by the site script only (decision 0019): following lives in this browser.
  const follow = html`<button type="button" class="follow" data-follow="${team.id}" data-name="${team.name}" aria-pressed="false" hidden>Follow this team</button>`;
  const head = html`${bigCrest(t, team.id)}${record(played, team.id)}<div>${follow}</div>`;
  // J13: the team's goals by scorer, only when the tournament shows scorers publicly.
  const ours = played.flatMap((f) =>
    (t.goals.get(f.id) ?? []).filter((g) => g.side === (f.home.id === team.id ? "HOME" : "AWAY")),
  );
  const teamScorers =
    ours.length > 0
      ? html`<h2>Goal scorers</h2><ul class="squad">${groupedGoals(ours).map(
          (g) => html`<li><span class="no">${String(g.n)}</span>${g.who}</li>`,
        )}</ul>`
      : "";
  const body = html`<div class="narrow"><p class="muted">${team.clubName} · <a href="${paths.ageGroup(t.id, a.id)}">${a.name}</a>${pool ? html` · <a href="${paths.pool(t.id, a.id, pool.id)}">${pool.name}</a>` : ""}</p>
${team.withdrawn ? html`<p><span class="badge">Withdrawn</span> This team has withdrawn from the tournament.</p>` : ""}
${nextCard}
${poolMatches.length > 0 ? html`<h2>Pool matches</h2><ul class="matches">${poolMatches.map((f) => matchItem(t, f))}</ul>` : ""}
${position}
${path}
${teamScorers}
${
  team.squad.length > 0
    ? html`<h2>Squad</h2><ul class="squad">${team.squad.map(
        (p) =>
          html`<li><span class="no">${p.shirtNumber === null ? "" : String(p.shirtNumber)}</span>${p.name}</li>`,
      )}</ul>`
    : ""
}</div>`;
  return shell(ctx, t, {
    title: team.name,
    subtitle: `${a.name} · ${team.clubName}`,
    head,
    description,
    crumbs: [
      { label: a.name, href: paths.ageGroup(t.id, a.id) },
      { label: team.name, href: paths.team(t.id, team.id) },
    ],
    body,
  });
}
