import type { NestExpressApplication } from "@nestjs/platform-express";
import {
  ageGroupBracketSchema,
  ageGroupChangeResultSchema,
  ageGroupStandingsSchema,
  deskViewSchema,
  resultPreviewSchema,
  tournamentDetailSchema,
  type AgeGroupDetail,
  type CompetitionStructureInput,
  type DeskFixture,
  type SlotSourceInput as SlotSource,
} from "@football/schemas";
import { randomUUID } from "node:crypto";
import request, { type Agent } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaService } from "../src/database/prisma.service.js";
import {
  SAME_ORIGIN,
  createTestUser,
  deleteTestUsers,
  signedInAgent,
  startApp,
} from "./support/app.js";

// An organiser's own structure (B2; decision 0012): Cambridge Cup 2026's 8th Grade, two
// groups of 4 feeding a Cup group and a Plate group, each ending in a final. Invented
// teams and scores (provisional).

const draw = (n: number): SlotSource[] => Array.from({ length: n }, () => ({ kind: "draw" }));
const pos = (group: string, position: number): SlotSource => ({
  kind: "position",
  group,
  position,
});
const final = (code: string, label: string, group: string, section: string) => ({
  code,
  label,
  home: pos(group, 1),
  away: pos(group, 2),
  drawAllowed: false,
  section,
});
const CAMBRIDGE_8TH: CompetitionStructureInput = {
  stages: [
    {
      code: "GROUPS",
      name: "Group play",
      groups: [
        { code: "A", name: "Group A", size: 4, rounds: 1, slots: draw(4) },
        { code: "B", name: "Group B", size: 4, rounds: 1, slots: draw(4) },
      ],
      matches: [],
    },
    {
      code: "PA",
      name: "Playoff A",
      groups: [
        {
          code: "CUP",
          name: "Cup group",
          size: 4,
          rounds: 1,
          slots: [pos("A", 1), pos("B", 1), pos("A", 2), pos("B", 2)],
        },
      ],
      matches: [final("CUP-F", "Cup final", "CUP", "Playoff A")],
    },
    {
      code: "PB",
      name: "Playoff B",
      groups: [
        {
          code: "PLATE",
          name: "Plate group",
          size: 4,
          rounds: 1,
          slots: [pos("A", 3), pos("B", 3), pos("A", 4), pos("B", 4)],
        },
      ],
      matches: [final("PLATE-F", "Plate final", "PLATE", "Playoff B")],
    },
  ],
  placings: [
    { position: 1, source: { kind: "winner", match: "CUP-F" } },
    { position: 2, source: { kind: "loser", match: "CUP-F" } },
    { position: 3, source: pos("CUP", 3) },
    { position: 4, source: pos("CUP", 4) },
    { position: 5, source: { kind: "winner", match: "PLATE-F" } },
    { position: 6, source: { kind: "loser", match: "PLATE-F" } },
    { position: 7, source: pos("PLATE", 3) },
    { position: 8, source: pos("PLATE", 4) },
  ],
};

let app: NestExpressApplication;
let prisma: PrismaService;
let owner: Agent;
let tournamentId = "";
let ageGroupId = "";
let detail: AgeGroupDetail;
const userIds: string[] = [];

beforeAll(async () => {
  app = await startApp();
  prisma = app.get(PrismaService);
  const user = await createTestUser(app);
  userIds.push(user.id);
  owner = await signedInAgent(app, user.email);
  let res = await owner
    .post("/api/tournaments")
    .set(SAME_ORIGIN)
    .send({ name: "Cambridge Cup", startDate: "2027-04-10", endDate: "2027-04-11" })
    .expect(201);
  tournamentId = tournamentDetailSchema.parse(res.body).id;
  res = await owner
    .post(`/api/tournaments/${tournamentId}/age-groups`)
    .set(SAME_ORIGIN)
    .send({ name: "8th Grade" })
    .expect(201);
  ageGroupId = tournamentDetailSchema.parse(res.body).ageGroups[0]?.id ?? "";
  for (const name of ["A1", "A2", "A3", "A4", "B1", "B2", "B3", "B4"]) {
    res = await owner
      .post(`${ageGroup()}/teams`)
      .set(SAME_ORIGIN)
      .send({ name, clubName: `${name} Club` })
      .expect(201);
  }
  detail = ageGroupChangeResultSchema.parse(res.body).ageGroup;
}, 60_000);

afterAll(async () => {
  await deleteTestUsers(app, userIds);
  await app.close();
});

const ageGroup = () => `/api/tournaments/${tournamentId}/age-groups/${ageGroupId}`;
const teamId = (name: string) => detail.teams.find((t) => t.name === name)?.id ?? "";
const nameOf = (id: string | null) => detail.teams.find((t) => t.id === id)?.name ?? null;
const putStructure = (body: object) =>
  owner.put(`${ageGroup()}/structure`).set(SAME_ORIGIN).send(body);
const place = (team: string, pool: string) =>
  owner
    .put(`${ageGroup()}/teams/${teamId(team)}/placement`)
    .set(SAME_ORIGIN)
    .send({ poolId: detail.pools.find((p) => p.name === pool)?.id ?? null });
const deskFixtures = async (): Promise<DeskFixture[]> =>
  deskViewSchema
    .parse((await owner.get(`/api/tournaments/${tournamentId}/desk`).expect(200)).body)
    .fixtures.filter((f) => f.ageGroupId === ageGroupId);
const save = (f: DeskFixture, homeGoals: number, awayGoals: number) =>
  owner
    .put(`/api/tournaments/${tournamentId}/fixtures/${f.id}/result`)
    .set(SAME_ORIGIN)
    .send({
      saveKey: randomUUID(),
      expectedVersion: f.resultVersion,
      change: { kind: "score", homeGoals, awayGoals },
    });
const standings = async () =>
  ageGroupStandingsSchema.parse((await owner.get(`${ageGroup()}/standings`).expect(200)).body);
const bracket = async () =>
  ageGroupBracketSchema.parse((await owner.get(`${ageGroup()}/bracket`).expect(200)).body);
/** The home side wins every game of the given group: higher draw positions finish higher. */
async function playGroup(code: string) {
  const fixtures = (await deskFixtures()).filter((f) => f.poolName === code);
  for (const f of fixtures) await save(f, 2, 0).expect(200);
  return fixtures.length;
}

describe("an organiser's own structure (B2; decision 0012)", () => {
  it("refuses a broken structure, with every problem in plain words", async () => {
    const broken = structuredClone(CAMBRIDGE_8TH);
    broken.stages[1]!.groups[0]!.slots[0] = pos("Z", 1);
    const res = await putStructure(broken).expect(400);
    expect(res.body.message).toMatch(/Z/);
    const fed = structuredClone(CAMBRIDGE_8TH);
    fed.stages[0]!.groups[0]!.slots[0] = pos("B", 1);
    expect((await putStructure(fed).expect(400)).body.message).toMatch(/first stage/);
  });

  it("is stored before lock, makes the draw's pools its first groups, and is audited", async () => {
    const res = await putStructure(CAMBRIDGE_8TH).expect(200);
    detail = ageGroupChangeResultSchema.parse(res.body).ageGroup;
    expect(detail.pools.map((p) => p.name)).toEqual(["A", "B"]);
    const audit = await prisma.auditEntry.findFirst({
      where: { entityId: ageGroupId, action: "age-group.structure" },
    });
    expect(audit?.after).toMatchObject({ custom: true });
  });

  it("holds each group to its size and locks with all its fixtures", async () => {
    for (const t of ["A1", "A2", "A3", "A4"]) await place(t, "A").expect(200);
    for (const t of ["B1", "B2", "B3", "B4"]) await place(t, "B").expect(200);
    const preview = await owner.get(`${ageGroup()}/draw/lock-preview`).expect(200);
    expect(preview.body.problems).toEqual([]);
    await owner.post(`${ageGroup()}/draw/lock`).set(SAME_ORIGIN).expect(200);
    const fixtures = await prisma.fixture.findMany({ where: { ageGroupId } });
    expect(fixtures).toHaveLength(26);
    const pools = await prisma.pool.findMany({
      where: { ageGroupId },
      orderBy: { sortOrder: "asc" },
    });
    expect(pools.map((p) => p.name)).toEqual(["A", "B", "CUP", "PLATE"]);
  });

  it("shows the Cup and Plate groups' games with places until the groups end", async () => {
    const cup = (await deskFixtures()).filter((f) => f.poolName === "CUP");
    expect(cup).toHaveLength(6);
    expect(cup[0]?.home).toEqual({ id: null, name: "1st in Group A" });
    expect(cup[0]?.away).toEqual({ id: null, name: "1st in Group B" });
    await save(cup[0]!, 1, 0).expect(409);
    // Only the draw's groups have tables yet.
    expect((await standings()).pools.map((p) => p.groupName)).toEqual(["Group A", "Group B"]);
  });

  it("fills the Cup and Plate groups from the group tables, and plays them", async () => {
    expect(await playGroup("A")).toBe(6);
    expect(await playGroup("B")).toBe(6);
    const table = await standings();
    expect(table.pools.map((p) => p.groupName)).toEqual([
      "Group A",
      "Group B",
      "Cup group",
      "Plate group",
    ]);
    const cup = table.pools.find((p) => p.poolName === "CUP");
    expect(cup?.rows.map((r) => r.team.name)).toEqual(["A1", "B1", "A2", "B2"]);
    const games = (await deskFixtures()).filter((f) => f.poolName === "CUP");
    expect([games[0]?.home.name, games[0]?.away.name]).toEqual(["A1", "B1"]);

    // A result is recorded for the teams it was played by (decision 0008 §4).
    await save(games[0]!, 0, 3).expect(200);
    const stored = await prisma.result.findFirstOrThrow({ where: { fixtureId: games[0]!.id } });
    expect([nameOf(stored.homeTeamId), nameOf(stored.awayTeamId)]).toEqual(["A1", "B1"]);
    const after = await standings();
    expect(after.pools.find((p) => p.poolName === "CUP")?.rows[0]?.team.name).toBe("B1");
  });

  it("previews a group correction with the Cup group's table and clears what it feeds", async () => {
    expect(await playGroup("CUP")).toBe(6);
    const cupFinal = (await bracket()).brackets
      .flatMap((b) => b.fixtures)
      .find((f) => f.label === "Cup final");
    expect(cupFinal?.home.id).not.toBeNull();
    // Reversing a Cup group game changes its table, so the final's sides change.
    const games = (await deskFixtures()).filter((f) => f.poolName === "CUP");
    const res = await owner
      .post(`/api/tournaments/${tournamentId}/fixtures/${games[1]!.id}/result-preview`)
      .set(SAME_ORIGIN)
      .send({ change: { kind: "score", homeGoals: 0, awayGoals: 9 } })
      .expect(200);
    const preview = resultPreviewSchema.parse(res.body);
    expect(preview.groupName).toBe("Cup group");
    expect(preview.standingsChanges.length).toBeGreaterThan(0);
  });

  it("shows later stages in blocks by section, with placings", async () => {
    const b = await bracket();
    expect(b.brackets.map((x) => [x.bracket, x.name, x.fixtures.length])).toEqual([
      ["playoff-a", "Playoff A", 7],
      ["playoff-b", "Playoff B", 7],
    ]);
    expect(b.placings).toHaveLength(8);
  });

  it("publishes the groups and each playoff page", async () => {
    const http = request(app.getHttpServer());
    const page = await http.get(`/t/${tournamentId}/a/${ageGroupId}`).expect(200);
    expect(page.text).toContain("Group A");
    expect(page.text).toContain("Cup group");
    expect(page.text).toContain(`/t/${tournamentId}/a/${ageGroupId}/playoff-a`);
    const playoff = await http.get(`/t/${tournamentId}/a/${ageGroupId}/playoff-a`).expect(200);
    expect(playoff.text).toContain("Cup final");
    await http.get(`/t/${tournamentId}/a/${ageGroupId}/plate`).expect(404);
    await http.get(`/t/${tournamentId}/a/${ageGroupId}/Bad_Slug`).expect(404);
  });

  it("cannot change while locked; unlock keeps it and drops the fed groups' pools", async () => {
    await putStructure(CAMBRIDGE_8TH).expect(409);
    // Unlocking needs no results; clear them directly rather than one by one.
    await prisma.result.deleteMany({ where: { fixture: { ageGroupId } } });
    await prisma.fixture.updateMany({ where: { ageGroupId }, data: { startedAt: null } });
    await owner.post(`${ageGroup()}/draw/unlock`).set(SAME_ORIGIN).send({}).expect(200);
    const row = await prisma.ageGroup.findUniqueOrThrow({ where: { id: ageGroupId } });
    expect(row.customStructure).toBe(true);
    const pools = await prisma.pool.findMany({ where: { ageGroupId } });
    expect(pools.map((p) => p.name).sort()).toEqual(["A", "B"]);
  });

  it("goes back to the format's pools, keeping placements in pools of the same name", async () => {
    const res = await owner.delete(`${ageGroup()}/structure`).set(SAME_ORIGIN).expect(200);
    const back = ageGroupChangeResultSchema.parse(res.body).ageGroup;
    expect(back.pools.map((p) => p.name)).toEqual(["A", "B", "C", "D"]);
    expect(back.teams.filter((t) => t.poolId !== null)).toHaveLength(8);
  });
});
