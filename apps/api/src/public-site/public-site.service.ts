import { Inject, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service.js";
import { PUBLIC_BASE_URL } from "./public-site.constants.js";
import { renderAgeGroupPage, renderBracketPage, renderPoolPage } from "./pages/age-group.js";
import type { PageContext } from "./pages/shared.js";
import { renderTeamPage } from "./pages/team.js";
import {
  renderFixturesPage,
  renderMatchPage,
  renderSearchPage,
  type MatchFilters,
} from "./pages/matches.js";
import { renderStatsPage } from "./pages/stats.js";
import { renderTournamentPage } from "./pages/tournament.js";
import { loadPublicTournament, publicVersion, type PublicTournament } from "./public-data.js";
import { renderSpikeTeamPage, type SpikeTeamPageData } from "./spike-team-page.js";

const NOT_FOUND = "Page not found.";

const DEMO_TIME_ZONE = "Pacific/Auckland";

@Injectable()
export class PublicSiteService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PUBLIC_BASE_URL) private readonly baseUrl: string,
  ) {}

  /**
   * Phase 0 spike page. It reads the database clock so the page depends on the database
   * like a real page will: with the database down it fails, and the CDN should serve its
   * last copy. The time read stands in for "when the data last changed".
   */
  async renderSpikeTeamPage(path: string): Promise<string> {
    let updatedAt: Date;
    try {
      const rows = await this.prisma.$queryRaw<{ now: Date }[]>`SELECT now() AS now`;
      updatedAt = rows[0]?.now ?? new Date(Number.NaN);
    } catch {
      throw new ServiceUnavailableException("Public data is temporarily unavailable");
    }

    const data: SpikeTeamPageData = {
      tournamentName: "Demo Cup 2027",
      teamName: "Demo FC U10",
      timeZone: DEMO_TIME_ZONE,
      nextMatch: {
        opponent: "Harbour City U10",
        pitch: "Pitch 3",
        kickoff: new Date("2027-01-16T21:20:00Z"),
      },
      results: [
        { opponent: "Northshore Rangers U10", goalsFor: 2, goalsAgainst: 1 },
        { opponent: "Eastern Suburbs U10", goalsFor: 0, goalsAgainst: 0 },
      ],
      updatedAt,
    };
    return renderSpikeTeamPage(data, { baseUrl: this.baseUrl, path });
  }

  // ---------- The public site (J1 to J3, J5, J6, J9; decision 0009) ----------

  tournamentPage(tournamentId: string, path: string): Promise<string> {
    return this.page(tournamentId, path, (ctx, t) => renderTournamentPage(ctx, t));
  }

  fixturesPage(tournamentId: string, path: string, filters: MatchFilters = {}): Promise<string> {
    return this.page(tournamentId, path, (ctx, t) => renderFixturesPage(ctx, t, filters));
  }

  matchPage(tournamentId: string, matchId: string, path: string): Promise<string> {
    return this.page(tournamentId, path, (ctx, t) => renderMatchPage(ctx, t, matchId));
  }

  statsPage(tournamentId: string, path: string): Promise<string> {
    return this.page(tournamentId, path, (ctx, t) => renderStatsPage(ctx, t));
  }

  searchPage(tournamentId: string, query: string, path: string): Promise<string> {
    return this.page(tournamentId, path, (ctx, t) => renderSearchPage(ctx, t, query));
  }

  ageGroupPage(tournamentId: string, ageGroupId: string, path: string): Promise<string> {
    return this.page(tournamentId, path, (ctx, t) => {
      const a = t.ageGroups.find((x) => x.id === ageGroupId);
      return a ? renderAgeGroupPage(ctx, t, a) : null;
    });
  }

  poolPage(tournamentId: string, ageGroupId: string, poolId: string, path: string) {
    return this.page(tournamentId, path, (ctx, t) => {
      const a = t.ageGroups.find((x) => x.id === ageGroupId);
      const pool = a?.pools.find((p) => p.id === poolId);
      return a && pool ? renderPoolPage(ctx, t, a, pool) : null;
    });
  }

  bracketPage(tournamentId: string, ageGroupId: string, which: string, path: string) {
    return this.page(tournamentId, path, (ctx, t) => {
      const a = t.ageGroups.find((x) => x.id === ageGroupId);
      return a ? renderBracketPage(ctx, t, a, which) : null;
    });
  }

  teamPage(tournamentId: string, teamId: string, path: string): Promise<string> {
    return this.page(tournamentId, path, (ctx, t) => {
      for (const a of t.ageGroups) {
        const team = a.teams.find((x) => x.id === teamId);
        if (team) return renderTeamPage(ctx, t, a, team);
      }
      return null;
    });
  }

  /** The live refresh check (J9; decision 0019): `{ version }`, or 404 for no tournament. */
  async version(tournamentId: string): Promise<{ version: string }> {
    let version: string | null;
    try {
      version = await publicVersion(this.prisma, tournamentId);
    } catch {
      throw new ServiceUnavailableException("Public data is temporarily unavailable");
    }
    if (version === null) throw new NotFoundException(NOT_FOUND);
    return { version };
  }

  /**
   * Loads the tournament and renders one page; null from `render` is "not found". A
   * database failure is a 503, which the CDN answers with its last good copy (J8).
   */
  private async page(
    tournamentId: string,
    path: string,
    render: (ctx: PageContext, t: PublicTournament) => string | null,
  ): Promise<string> {
    let t: PublicTournament | null;
    try {
      t = await loadPublicTournament(this.prisma, tournamentId);
    } catch {
      throw new ServiceUnavailableException("Public data is temporarily unavailable");
    }
    const page = t ? render({ baseUrl: this.baseUrl, path }, t) : null;
    if (page === null) throw new NotFoundException(NOT_FOUND);
    return page;
  }
}
