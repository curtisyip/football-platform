import { Injectable } from "@nestjs/common";
import {
  clubNameKey,
  findSameClubInPools,
  findSimilarClubs,
  getFormat,
  sameClubMessage,
} from "@football/engine";
import { AccountsService } from "../accounts/accounts.service.js";
import { AuditService } from "../audit/audit.service.js";
import { PrismaService } from "../database/prisma.service.js";
import { fixtureRows, templateStructure } from "../draw/structure.js";
import type { Prisma } from "../generated/prisma/client.js";
import {
  AGE_GROUPS,
  DEV_DESK,
  DEV_MANAGER,
  DEV_REFEREE,
  DEV_PLAYERS,
  DEV_ORGANISER,
  LOCKED_AGE_GROUPS,
  PLACED_AGE_GROUPS,
  SEED_ACTOR,
  VENUES,
  seedScore,
  teamsFor,
  type SeedTeam,
} from "./seed-data.js";

type Tx = Prisma.TransactionClient;
const FORMAT = "POOLS_4X4_CUP8_PLATE8";
const CONTACT_FIELDS = ["contactName", "contactEmail", "contactPhone"] as const;

export interface SeedOptions {
  email?: string;
  name?: string;
  password?: string;
  /**
   * Lock the draw of LOCKED_AGE_GROUPS, creating their fixtures, enter invented results
   * give the dev desk account access, and give the dev team manager
   * the first U9 team with invented players, and the dev referee three U10 matches. Off unless asked.
   */
  lockDraws?: boolean;
}

export interface SeedSummary {
  organiserEmail: string;
  createdOrganiser: boolean;
  tournamentId: string;
  tournamentName: string;
  teams: number;
  fixtures: number;
  results: number;
  warnings: string[];
}

/**
 * Development seed (C6): one tournament with 4 age groups of 16 invented teams, including
 * deliberately messy rows (see seed-data.ts), and optionally some draws locked. Each run adds a new tournament; nothing is
 * deleted. Every row is audited with the actor "seed script". Development and tests only.
 */
@Injectable()
export class DevSeedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly accounts: AccountsService,
  ) {}

  async run(options: SeedOptions = {}): Promise<SeedSummary> {
    const email = options.email ?? DEV_ORGANISER.email;
    let organiser = await this.prisma.user.findUnique({ where: { email } });
    const createdOrganiser = !organiser;
    if (!organiser) {
      const created = await this.accounts.create(
        {
          email,
          name: options.name ?? DEV_ORGANISER.name,
          role: "ORGANISER",
          password: options.password ?? DEV_ORGANISER.password,
        },
        SEED_ACTOR,
      );
      organiser = await this.prisma.user.findUniqueOrThrow({ where: { id: created.id } });
    }
    if (organiser.role !== "ORGANISER") throw new Error(`${email} is not an organiser account.`);
    const organiserId = organiser.id;

    const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
    const tournamentName = `Dev Cup (seeded ${stamp} UTC)`;
    const warnings: string[] = [];
    let fixtureCount = 0;
    let resultCount = 0;
    const desk = options.lockDraws ? await this.deskAccount() : null;
    const manager = options.lockDraws ? await this.seedAccount(DEV_MANAGER, "TEAM_MANAGER") : null;
    const referee = options.lockDraws ? await this.seedAccount(DEV_REFEREE, "REFEREE") : null;

    const tournamentId = await this.prisma.$transaction(
      async (tx) => {
        const record = (entry: Omit<Parameters<AuditService["record"]>[1], "actor">) =>
          this.audit.record(tx, { actor: SEED_ACTOR, ...entry });

        const tournament = await tx.tournament.create({
          data: {
            organiserId,
            name: tournamentName,
            startDate: new Date("2027-01-16T00:00:00Z"),
            endDate: new Date("2027-01-17T00:00:00Z"),
          },
        });
        const tid = tournament.id;
        await record({
          tournamentId: tid,
          action: "tournament.create",
          entityType: "tournament",
          entityId: tid,
          after: { name: tournamentName },
        });

        for (const [vIndex, venue] of VENUES.entries()) {
          const v = await tx.venue.create({
            data: {
              tournamentId: tid,
              name: venue.name,
              address: venue.address,
              sortOrder: vIndex,
              pitches: { create: venue.pitches.map((name, i) => ({ name, sortOrder: i })) },
            },
          });
          await record({
            tournamentId: tid,
            action: "venue.create",
            entityType: "venue",
            entityId: v.id,
            after: { name: venue.name, pitches: venue.pitches },
          });
        }

        const clubs = new Map<string, { id: string; name: string }>();
        for (const [aIndex, ageGroupName] of AGE_GROUPS.entries()) {
          const format = getFormat(FORMAT);
          const ageGroup = await tx.ageGroup.create({
            data: {
              tournamentId: tid,
              name: ageGroupName,
              format: FORMAT,
              sortOrder: aIndex,
              pools: { create: format.poolNames.map((name, i) => ({ name, sortOrder: i })) },
            },
            include: { pools: { orderBy: { sortOrder: "asc" } } },
          });
          await record({
            tournamentId: tid,
            action: "age-group.create",
            entityType: "age-group",
            entityId: ageGroup.id,
            after: { name: ageGroupName, pools: [...format.poolNames] },
          });

          const created: {
            id: string;
            seed: number | null;
            team: SeedTeam;
            clubId: string;
            clubName: string;
          }[] = [];
          for (const team of teamsFor(ageGroupName, aIndex)) {
            const club = await this.club(tx, organiserId, team.clubName, clubs, warnings, (entry) =>
              record({ tournamentId: tid, ...entry }),
            );
            const row = await tx.teamEntry.create({
              data: {
                ageGroupId: ageGroup.id,
                clubId: club.id,
                name: team.name,
                seed: team.seed,
                contactName: team.contactName,
                contactEmail: team.contactEmail,
                contactPhone: team.contactPhone,
              },
            });
            await record({
              tournamentId: tid,
              action: "team.create",
              entityType: "team",
              entityId: row.id,
              after: { ...team, clubId: club.id, clubName: club.name },
              personalFields: CONTACT_FIELDS,
            });
            created.push({
              id: row.id,
              seed: team.seed,
              team,
              clubId: club.id,
              clubName: club.name,
            });
          }

          if (!PLACED_AGE_GROUPS.includes(ageGroupName)) continue;
          const placements = snakePlacements(created, ageGroup.pools.length);
          for (const p of placements) {
            const pool = ageGroup.pools[p.poolIndex];
            if (!pool) continue;
            await tx.poolPlacement.create({
              data: {
                teamEntryId: p.id,
                ageGroupId: ageGroup.id,
                poolId: pool.id,
                position: p.position,
              },
            });
            await record({
              tournamentId: tid,
              action: "pool-placement.move",
              entityType: "team",
              entityId: p.id,
              before: { poolId: null, poolName: null, position: null },
              after: { poolId: pool.id, poolName: pool.name, position: p.position },
            });
          }
          const sameClub = findSameClubInPools(
            placements.map((p) => ({
              teamName: p.team.name,
              clubId: p.clubId,
              clubName: p.clubName,
              poolName: ageGroup.pools[p.poolIndex]?.name ?? null,
            })),
          );
          warnings.push(...sameClub.map((g) => `${ageGroupName}: ${sameClubMessage(g)}`));

          if (!options.lockDraws || !LOCKED_AGE_GROUPS.includes(ageGroupName)) continue;
          const groups = ageGroup.pools.map((pool, poolIndex) => ({
            poolId: pool.id,
            name: pool.name,
            teamIds: placements
              .filter((p) => p.poolIndex === poolIndex)
              .sort((x, y) => x.position - y.position)
              .map((p) => p.id),
          }));
          const structure = templateStructure(
            ageGroup.format,
            tournament,
            new Map(groups.map((g) => [g.name, g.teamIds.length])),
          );
          const rows = fixtureRows(ageGroup.id, structure, groups);
          await tx.fixture.createMany({ data: rows });
          await tx.ageGroup.update({
            where: { id: ageGroup.id },
            data: {
              drawLockedAt: new Date(),
              structure: structure as unknown as Prisma.InputJsonValue,
            },
          });
          await record({
            tournamentId: tid,
            action: "draw.lock",
            entityType: "age-group",
            entityId: ageGroup.id,
            before: { locked: false },
            after: { locked: true, fixtures: rows.length },
          });
          fixtureCount += rows.length;

          const storedFixtures = await tx.fixture.findMany({
            where: { ageGroupId: ageGroup.id, stage: "POOL" },
            include: { pool: { select: { name: true } } },
          });
          for (const f of storedFixtures) {
            const score = seedScore(ageGroupName, {
              poolName: f.pool?.name ?? "",
              round: f.round,
              sequence: f.sequence,
            });
            if (!score) continue;
            const [homeGoals, awayGoals] = score;
            const result = { outcome: "PLAYED" as const, forfeitedBy: null, homeGoals, awayGoals };
            await tx.result.create({
              data: { fixtureId: f.id, ...result, enteredById: organiserId },
            });
            await tx.fixture.update({ where: { id: f.id }, data: { resultVersion: 1 } });
            await record({
              tournamentId: tid,
              action: "result.enter",
              entityType: "fixture",
              entityId: f.id,
              before: { result: null, version: 0 },
              after: { result, version: 1, label: f.label },
            });
            resultCount += 1;
          }
        }
        if (manager) {
          const team = await tx.teamEntry.findFirstOrThrow({
            where: { ageGroup: { tournamentId: tid, name: "U9" } },
            orderBy: { name: "asc" },
          });
          await tx.teamManager.create({ data: { teamEntryId: team.id, userId: manager.id } });
          await record({
            tournamentId: tid,
            action: "team-manager.grant",
            entityType: "team",
            entityId: team.id,
            after: { userId: manager.id },
          });
          for (const p of DEV_PLAYERS) {
            const player = await tx.player.create({
              data: {
                teamEntryId: team.id,
                fullName: p.fullName,
                birthDate: new Date(`${p.birthDate}T00:00:00Z`),
                shirtNumber: p.shirtNumber,
                passportNumber: p.passportNumber,
                passportExpiry: p.passportExpiry ? new Date(`${p.passportExpiry}T00:00:00Z`) : null,
              },
            });
            await record({
              tournamentId: tid,
              action: "player.create",
              entityType: "player",
              entityId: player.id,
              after: { teamId: team.id, ...p, passportChecked: false },
              personalFields: ["fullName", "birthDate", "passportNumber", "passportExpiry"],
            });
          }
        }
        if (referee) {
          await tx.refereeAccess.create({ data: { tournamentId: tid, userId: referee.id } });
          await record({
            tournamentId: tid,
            action: "referee.grant",
            entityType: "user",
            entityId: referee.id,
            after: {},
          });
          const matches = await tx.fixture.findMany({
            where: { ageGroup: { tournamentId: tid, name: "U10" } },
            orderBy: { sequence: "asc" },
            take: 3,
          });
          for (const f of matches) {
            await tx.refereeAppointment.create({
              data: { fixtureId: f.id, tournamentId: tid, userId: referee.id },
            });
            await record({
              tournamentId: tid,
              action: "referee.appoint",
              entityType: "fixture",
              entityId: f.id,
              before: { refereeId: null, label: f.label },
              after: { refereeId: referee.id, label: f.label },
            });
          }
        }
        if (desk) {
          await tx.deskAccess.create({ data: { tournamentId: tid, userId: desk.id } });
          await record({
            tournamentId: tid,
            action: "desk-access.grant",
            entityType: "user",
            entityId: desk.id,
            after: { name: desk.name },
          });
        }
        return tid;
      },
      { timeout: 60_000 },
    );

    return {
      organiserEmail: email,
      createdOrganiser,
      tournamentId,
      tournamentName,
      teams: AGE_GROUPS.length * 16,
      fixtures: fixtureCount,
      results: resultCount,
      warnings,
    };
  }

  /** A dev team manager or referee account, created the first time (decision 0018). */
  private async seedAccount(
    account: { email: string; name: string; password: string },
    role: "TEAM_MANAGER" | "REFEREE",
  ) {
    const existing = await this.prisma.user.findUnique({ where: { email: account.email } });
    if (existing) return existing;
    const created = await this.accounts.create({ ...account, role }, SEED_ACTOR);
    return this.prisma.user.findUniqueOrThrow({ where: { id: created.id } });
  }

  /** The dev desk account, created the first time (A2). */
  private async deskAccount() {
    const existing = await this.prisma.user.findUnique({ where: { email: DEV_DESK.email } });
    if (existing) return existing;
    const created = await this.accounts.create({ ...DEV_DESK, role: "DESK" }, SEED_ACTOR);
    return this.prisma.user.findUniqueOrThrow({ where: { id: created.id } });
  }

  /** The organiser's club for a typed name: reused by name key, or created (C3). */
  private async club(
    tx: Tx,
    organiserId: string,
    clubName: string,
    cache: Map<string, { id: string; name: string }>,
    warnings: string[],
    record: (entry: {
      action: string;
      entityType: string;
      entityId: string;
      after: Record<string, unknown>;
    }) => Promise<void>,
  ) {
    const nameKey = clubNameKey(clubName);
    const cached = cache.get(nameKey);
    if (cached) return cached;
    const existing = await tx.club.findUnique({
      where: { organiserId_nameKey: { organiserId, nameKey } },
    });
    if (existing) {
      cache.set(nameKey, existing);
      return existing;
    }
    const others = await tx.club.findMany({ where: { organiserId }, select: { name: true } });
    const name = clubName.trim().replace(/\s+/g, " ");
    const club = await tx.club.create({ data: { organiserId, name, nameKey } });
    await record({ action: "club.create", entityType: "club", entityId: club.id, after: { name } });
    for (const other of findSimilarClubs(name, others)) {
      warnings.push(`Club "${name}" looks like "${other.name}".`);
    }
    cache.set(nameKey, club);
    return club;
  }
}

/**
 * Snake placement by seed (1 to A, 2 to B, 3 to C, 4 to D, 5 to D, 6 to C, ...), with
 * unseeded teams last. A development shortcut only: the real seeded draw (D2, pots with
 * a random seed) arrives in Phase 8.
 */
export function snakePlacements<T extends { seed: number | null }>(
  teams: readonly T[],
  poolCount: number,
): (T & { poolIndex: number; position: number })[] {
  const ordered = [...teams].sort((a, b) => (a.seed ?? Infinity) - (b.seed ?? Infinity));
  return ordered.map((team, index) => {
    const row = Math.floor(index / poolCount);
    const column = index % poolCount;
    const poolIndex = row % 2 === 0 ? column : poolCount - 1 - column;
    return { ...team, poolIndex, position: row + 1 };
  });
}
