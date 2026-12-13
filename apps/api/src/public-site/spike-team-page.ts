import { formatMatchTime, formatUpdatedAt } from "./format.js";
import { html } from "./html.js";
import { renderPage } from "./layout.js";

/**
 * Phase 0 spike (CLAUDE.md, Phase 0): proves server-rendered HTML, link previews and
 * cache headers. Demo data only; real team pages (J3) are built in Phase 6.
 */
export interface SpikeTeamPageData {
  tournamentName: string;
  teamName: string;
  timeZone: string;
  nextMatch: { opponent: string; pitch: string; kickoff: Date };
  results: { opponent: string; goalsFor: number; goalsAgainst: number }[];
  /** When the underlying data last changed. Rendered into the HTML, never computed in the browser. */
  updatedAt: Date;
}

export interface SpikePageContext {
  baseUrl: string;
  path: string;
}

export function renderSpikeTeamPage(data: SpikeTeamPageData, ctx: SpikePageContext): string {
  const kickoff = formatMatchTime(data.nextMatch.kickoff, data.timeZone);
  const updated = formatUpdatedAt(data.updatedAt, data.timeZone);
  const description = `Next match: ${kickoff} vs ${data.nextMatch.opponent}, ${data.nextMatch.pitch}`;

  const body = html`<main>
<p class="muted">${data.tournamentName}</p>
<h1>${data.teamName}</h1>
<section class="card next" aria-labelledby="next-heading">
<h2 id="next-heading" style="margin-top:0">Next match</h2>
<p><strong>${kickoff}</strong><br>vs ${data.nextMatch.opponent}<br>${data.nextMatch.pitch}</p>
</section>
<h2>Results</h2>
<table>
<thead><tr><th>Opponent</th><th class="n">Score</th></tr></thead>
<tbody>
${data.results.map(
  (r) => html`<tr><td>${r.opponent}</td><td class="n">${r.goalsFor}–${r.goalsAgainst}</td></tr>
`,
)}</tbody>
</table>
<footer>Last updated <time datetime="${data.updatedAt.toISOString()}">${updated}</time>. Refresh the page for the latest scores.</footer>
</main>`;

  return renderPage(
    {
      title: `${data.teamName} · ${data.tournamentName}`,
      description,
      canonicalUrl: new URL(ctx.path, ctx.baseUrl).toString(),
      imageUrl: new URL("/assets/og-default.png", ctx.baseUrl).toString(),
      imageWidth: 1200,
      imageHeight: 630,
      siteName: data.tournamentName,
      noindex: true,
    },
    body,
  );
}
