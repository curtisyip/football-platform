import { Inject, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service.js";
import { PUBLIC_BASE_URL } from "./public-site.constants.js";
import { renderSpikeTeamPage, type SpikeTeamPageData } from "./spike-team-page.js";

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
}
