import { describe, expect, it } from "vitest";
import { renderSpikeTeamPage, type SpikeTeamPageData } from "./spike-team-page.js";

const data: SpikeTeamPageData = {
  tournamentName: "Demo Cup 2027",
  teamName: `Smith & Sons "A" <U10>`,
  timeZone: "Pacific/Auckland",
  nextMatch: {
    opponent: "Harbour City U10",
    pitch: "Pitch 3",
    kickoff: new Date("2027-01-16T21:20:00Z"),
  },
  results: [{ opponent: "Northshore Rangers U10", goalsFor: 2, goalsAgainst: 1 }],
  updatedAt: new Date("2026-12-13T03:39:00Z"),
};
const page = renderSpikeTeamPage(data, { baseUrl: "https://example.nz", path: "/spike/team" });

describe("renderSpikeTeamPage", () => {
  it("puts link-preview tags with absolute URLs in the head", () => {
    const head = page.slice(0, page.indexOf("</head>"));
    expect(head).toContain('<meta property="og:url" content="https://example.nz/spike/team">');
    expect(head).toContain(
      '<meta property="og:image" content="https://example.nz/static/og-default.png">',
    );
    expect(head).toContain('<meta property="og:image:width" content="1200">');
    expect(head).toContain(
      '<meta property="og:description" content="Next match: Sun 17 Jan, 10:20 am vs Harbour City U10, Pitch 3">',
    );
  });

  it("escapes team names everywhere they appear", () => {
    expect(page).not.toContain("<U10>");
    expect(page).toContain("Smith &amp; Sons &quot;A&quot; &lt;U10&gt;");
  });

  it("renders the last-updated time as server HTML, in NZ time", () => {
    expect(page).toContain('<time datetime="2026-12-13T03:39:00.000Z">13 Dec, 4:39 pm NZDT</time>');
  });

  it("ships no JavaScript and stays small", () => {
    expect(page).not.toMatch(/<script/i);
    expect(Buffer.byteLength(page)).toBeLessThan(14_000);
  });

  it("is marked noindex while it is a spike", () => {
    expect(page).toContain('<meta name="robots" content="noindex">');
  });
});
