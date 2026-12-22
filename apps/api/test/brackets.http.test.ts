import type { NestExpressApplication } from "@nestjs/platform-express";
import { generateStageFixtures } from "@football/engine";
import {
  ageGroupBracketSchema,
  competitionStructureSchema,
  deskViewSchema,
  resultPreviewSchema,
  resultSaveResponseSchema,
  tournamentDetailSchema,
  type AgeGroupBracket,
  type DeskFixture,
  type ResultChange,
} from "@football/schemas";
import { randomUUID } from "node:crypto";
import type { Agent } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaService } from "../src/database/prisma.service.js";
import { Prisma } from "../src/generated/prisma/client.js";
import { SAME_ORIGIN, createTestUser, deleteTestUsers, signedInAgent } from "./support/app.js";
import { startSeeded } from "./support/seeded.js";

// Cup and Plate brackets (E2 to E5, G3; decision 0008), on the seeded U10.

let app: NestExpressApplication;
let organiser: Agent;
let desk: Agent;
let stranger: Agent;
let prisma: PrismaService;
let tournamentId: string;
let u10: string;
const userIds: string[] = [];

beforeAll(async () => {
  const seeded = await startSeeded();
  app = seeded.app;
  organiser = seeded.agent;
  tournamentId = seeded.tournament.id;
  u10 = seeded.ageGroupUrl("U10");
  userIds.push(seeded.userId);
  prisma = app.get(PrismaService);
  await organiser.post(`${u10}/draw/lock`).set(SAME_ORIGIN).expect(200);
  const deskUser = await createTestUser(app, "DESK");
  const other = await createTestUser(app);
  userIds.push(deskUser.id, other.id);
  await organiser
    .post(`/api/tournaments/${tournamentId}/desk-access`)
    .set(SAME_ORIGIN)
    .send({ email: deskUser.email })
    .expect(201);
  desk = await signedInAgent(app, deskUser.email);
  stranger = await signedInAgent(app, other.email);
}, 60_000);

afterAll(async () => {
  await deleteTestUsers(app, userIds);
  await app.close();
});

const base = () => `/api/tournaments/${tournamentId}`;
const bracket = async (agent: Agent = organiser): Promise<AgeGroupBracket> =>
  ageGroupBracketSchema.parse((await agent.get(`${u10}/bracket`).expect(200)).body);
const knockout = async (label: string): Promise<DeskFixture> => {
  const f = (await bracket()).brackets.flatMap((b) => b.fixtures).find((x) => x.label === label);
  if (!f) throw new Error(`No fixture ${label}`);
  return f;
};
const pool = async (name: string) =>
  deskViewSchema
    .parse((await organiser.get(`${base()}/desk`).expect(200)).body)
    .fixtures.filter((f) => f.ageGroupName === "U10" && f.poolName === name);
const save = (
  fixture: Pick<DeskFixture, "id" | "resultVersion">,
  change: ResultChange,
  options: { agent?: Agent; confirmClears?: string[] } = {},
) =>
  (options.agent ?? organiser)
    .put(`${base()}/fixtures/${fixture.id}/result`)
    .set(SAME_ORIGIN)
    .send({
      saveKey: randomUUID(),
      expectedVersion: fixture.resultVersion,
      change,
      ...(options.confirmClears ? { confirmClears: options.confirmClears } : {}),
    });
const score = (homeGoals: number, awayGoals: number, extra: object = {}): ResultChange => ({
  kind: "score",
  homeGoals,
  awayGoals,
  ...extra,
});
const rules = async () =>
  tournamentDetailSchema.parse((await organiser.get(base()).expect(200)).body).rules;
const putRules = async (change: object) =>
  organiser
    .put(`${base()}/rules`)
    .set(SAME_ORIGIN)
    .send({ ...(await rules()), ...change });

/**
 * Pool A's fixtures in sequence order are 1v2, 3v4, 1v3, 2v4, 1v4, 2v3 (draw positions).
 * These scores leave positions 1 (X) and 2 (Y) level on points and head-to-head and goal
 * difference; Y has scored more, X has conceded less.
 */
const POOL_A: [number, number][] = [
  [0, 0],
  [1, 0],
  [1, 0],
  [5, 4],
  [1, 0],
  [5, 4],
];
let X = "";
let Y = "";
let B2 = "";

describe("brackets (E2, E3)", () => {
  it("are created on lock with every side a placeholder", async () => {
    const b = await bracket();
    expect(b.brackets.map((x) => [x.name, x.fixtures.length])).toEqual([
      ["Cup", 12],
      ["Plate", 12],
    ]);
    const [qf1] = b.brackets[0]?.fixtures ?? [];
    expect(qf1).toMatchObject({
      stage: "CUP",
      poolName: null,
      label: "Cup QF1",
      home: { id: null, name: "1st in Pool A" },
      away: { id: null, name: "2nd in Pool B" },
      status: "awaiting",
    });
    expect((await knockout("Cup SF1")).home).toEqual({ id: null, name: "Winner Cup QF1" });
    expect(b.placings).toHaveLength(16);
    expect(b.placings.every((p) => p.team === null)).toBe(true);
  });

  it("refuse a knockout result or kick-off before the teams are known", async () => {
    const qf1 = await knockout("Cup QF1");
    const res = await save(qf1, score(1, 0)).expect(409);
    expect(res.body.message).toBe(
      "The teams for Cup QF1 are not known yet. Enter the results that decide them first.",
    );
    await organiser
      .put(`${base()}/fixtures/${qf1.id}/kick-off`)
      .set(SAME_ORIGIN)
      .send({ started: true })
      .expect(409);
  });

  it("fill quarter-final sides once a pool is complete", async () => {
    for (const name of ["B", "C", "D"]) {
      for (const f of await pool(name)) await save(f, score(1, 0)).expect(200);
    }
    const a = await pool("A");
    X = a[0]?.home.name ?? "";
    Y = a[0]?.away.name ?? "";
    // Extra time and penalties belong to knockouts only.
    const refused = await save(a[0] as DeskFixture, score(0, 0, { decidedBy: "PENALTIES" })).expect(
      400,
    );
    expect(refused.body.message).toBe(
      "Extra time and penalties are recorded only in knockout matches.",
    );

    for (const [i, f] of a.slice(0, 5).entries()) {
      const [h, w] = POOL_A[i] ?? [0, 0];
      await save(f, score(h, w)).expect(200);
    }
    let qf1 = await knockout("Cup QF1");
    expect(qf1.home).toEqual({ id: null, name: "1st in Pool A" });
    B2 = qf1.away.name;
    expect(qf1.away.id).not.toBeNull();

    const [h, w] = POOL_A[5] ?? [0, 0];
    await save(a[5] as DeskFixture, score(h, w)).expect(200);
    qf1 = await knockout("Cup QF1");
    expect(qf1.home.name).toBe(Y); // more goals scored (default tiebreakers)
    expect((await knockout("Cup QF3")).away.name).toBe(X);
  }, 60_000);
});

describe("knockout results (G3)", () => {
  it("need a winner: extra time or penalties when level", async () => {
    const qf1 = await knockout("Cup QF1");
    let res = await save(qf1, score(1, 1)).expect(400);
    expect(res.body.message).toBe(
      "A knockout match needs a winner: record extra time or penalties.",
    );
    res = await save(
      qf1,
      score(1, 1, { decidedBy: "PENALTIES", homePenalties: 4, awayPenalties: 4 }),
    ).expect(400);
    expect(res.body.message).toBe("A penalty shoot-out cannot end level.");

    res = await save(
      qf1,
      score(1, 1, { decidedBy: "PENALTIES", homePenalties: 4, awayPenalties: 3 }),
    ).expect(200);
    const saved = resultSaveResponseSchema.parse(res.body).fixture;
    expect(saved).toMatchObject({
      status: "finished",
      winner: "HOME",
      result: {
        homeGoals: 1,
        awayGoals: 1,
        decidedBy: "PENALTIES",
        homePenalties: 4,
        awayPenalties: 3,
      },
    });
    expect((await knockout("Cup SF1")).home.name).toBe(Y);
    expect((await knockout("Cup 5th–8th semi 1")).home.name).toBe(B2);
    // The result records the teams it was entered for (decision 0008 §4).
    const stored = await prisma.result.findUniqueOrThrow({ where: { fixtureId: qf1.id } });
    expect([stored.homeTeamId, stored.awayTeamId]).toEqual([qf1.home.id, qf1.away.id]);
  });
});

describe("corrections that reach the bracket (E3, E4, G4)", () => {
  it("preview the slots that change and the knockout results they clear", async () => {
    const first = (await pool("A"))[0] as DeskFixture; // X v Y, 0-0
    const res = await organiser
      .post(`${base()}/fixtures/${first.id}/result-preview`)
      .set(SAME_ORIGIN)
      .send({ change: score(1, 0) })
      .expect(200);
    const preview = resultPreviewSchema.parse(res.body);
    expect(preview.poolName).toBe("A");
    expect(preview.bracketChanges).toEqual(
      expect.arrayContaining([
        { label: "Cup QF1 (home)", before: Y, after: X },
        { label: "Cup QF3 (away)", before: X, after: Y },
      ]),
    );
    const qf1 = await knockout("Cup QF1");
    expect(preview.clears).toEqual([
      { fixtureId: qf1.id, label: "Cup QF1", result: `${Y} 1-1 ${B2}` },
    ]);
  });

  it("are refused unless confirmed, and only the organiser can confirm", async () => {
    const first = (await pool("A"))[0] as DeskFixture;
    const qf1 = await knockout("Cup QF1");
    let res = await save(first, score(1, 0)).expect(409);
    expect(res.body).toMatchObject({
      code: "bracket-changed",
      message: "This correction also changes Cup QF1. Preview it again and confirm.",
    });
    res = await save(first, score(1, 0), { agent: desk, confirmClears: [qf1.id] }).expect(403);
    expect(res.body.message).toMatch(/Only the organiser can confirm it/);

    res = await save(first, score(1, 0), { confirmClears: [qf1.id] }).expect(200);
    const saved = resultSaveResponseSchema.parse(res.body);
    expect(saved.cleared).toHaveLength(1);
    expect(saved.cleared[0]).toMatchObject({ id: qf1.id, result: null, home: { name: X } });
    const entry = await prisma.auditEntry.findFirstOrThrow({
      where: { entityId: qf1.id, action: "result.clear" },
    });
    expect(entry.after).toMatchObject({ result: null, because: "correction of Pool A, round 1" });
    expect((await knockout("Cup SF1")).home).toEqual({ id: null, name: "Winner Cup QF1" });

    // Back to 0-0: Cup QF1 has no result now, so nothing else is touched.
    await save((await pool("A"))[0] as DeskFixture, score(0, 0)).expect(200);
    expect((await knockout("Cup QF1")).home.name).toBe(Y);
  });

  it("clear what follows a corrected knockout result", async () => {
    const qf1 = await knockout("Cup QF1");
    await save(qf1, score(2, 0)).expect(200);
    const qf2 = await knockout("Cup QF2");
    await save(qf2, score(1, 0)).expect(200);
    const sf1 = await knockout("Cup SF1");
    await save(sf1, score(3, 2, { decidedBy: "EXTRA_TIME" })).expect(200);

    const corrected = await knockout("Cup QF1");
    const preview = resultPreviewSchema.parse(
      (
        await organiser
          .post(`${base()}/fixtures/${corrected.id}/result-preview`)
          .set(SAME_ORIGIN)
          .send({ change: score(0, 2) })
          .expect(200)
      ).body,
    );
    expect(preview.poolName).toBeNull();
    expect(preview.clears.map((c) => c.label)).toEqual(["Cup SF1"]);
    const res = await save(corrected, score(0, 2), {
      confirmClears: preview.clears.map((c) => c.fixtureId),
    }).expect(200);
    expect(resultSaveResponseSchema.parse(res.body).cleared.map((f) => f.label)).toEqual([
      "Cup SF1",
    ]);
    expect((await knockout("Cup SF1")).home.name).toBe(B2);
  });
});

describe("changes with no preview step (E4)", () => {
  it("tie decisions and rule changes cannot silently change a played knockout match", async () => {
    // Start from a Cup QF1 with no result.
    await save(await knockout("Cup QF1"), { kind: "clear" }).expect(200);

    // With wins as the only tiebreaker, X and Y are level: Cup QF1's home side is unknown.
    await putRules({ tiebreakers: ["wins"] }).then((r) => expect(r.status).toBe(200));
    expect((await knockout("Cup QF1")).home).toEqual({ id: null, name: "1st in Pool A" });
    const standings = (await organiser.get(`${u10}/standings`).expect(200)).body;
    const poolA = standings.pools.find((p: { poolName: string }) => p.poolName === "A");
    const order = (names: string[]) =>
      names.map(
        (n) => poolA.rows.find((r: { team: { name: string } }) => r.team.name === n).team.id,
      );
    const decide = (names: string[]) =>
      organiser
        .put(`${u10}/pools/${poolA.poolId}/tie-decision`)
        .set(SAME_ORIGIN)
        .send({ order: order(names) });
    expect((await decide([Y, X])).status).toBe(200);
    const qf1 = await knockout("Cup QF1");
    expect(qf1.home.name).toBe(Y);
    await save(qf1, score(2, 1)).expect(200);

    const changedMind = await decide([X, Y]);
    expect(changedMind.status).toBe(409);
    expect(changedMind.body.message).toBe(
      "This would change the teams in U10 Cup QF1, which already kicked off or have a result. Clear those results first.",
    );
    const goalsAgainst = await putRules({ tiebreakers: ["goals-against"] });
    expect(goalsAgainst.status).toBe(409);
    expect(goalsAgainst.body.message).toMatch(/U10 Cup QF1/);
    // A change that leaves the bracket alone is fine.
    expect((await putRules({ forfeitGoals: 4 })).status).toBe(200);
  });
});

describe("final placings (decision 0008 §6)", () => {
  it("follow the bracket through to positions 1 to 16", async () => {
    for (const round of [1, 2, 3]) {
      const b = await bracket();
      for (const f of b.brackets.flatMap((x) => x.fixtures)) {
        const inRound =
          round === 1
            ? f.label.includes("QF")
            : round === 2
              ? /SF|semi/.test(f.label)
              : /final|place/.test(f.label);
        if (!inRound || f.result) continue;
        await save(f, score(2, 0)).expect(200);
      }
    }
    const b = await bracket();
    const teams = b.placings.map((p) => p.team?.id);
    expect(teams.every(Boolean)).toBe(true);
    expect(new Set(teams).size).toBe(16);
    const final = b.brackets[0]?.fixtures.find((f) => f.label === "Cup final");
    expect(b.placings[0]?.team).toEqual(final?.home);
    expect(b.placings[8]?.team).toEqual(
      b.brackets[1]?.fixtures.find((f) => f.label === "Plate final")?.home,
    );
  }, 60_000);

  it("are not shown to another organiser", async () => {
    await stranger.get(`${u10}/bracket`).expect(404);
    await bracket(desk); // a desk volunteer with access may see them
  });
});

describe("structure (decision 0012)", () => {
  it("is stored on lock, and every fixture has its code in it", async () => {
    const id = u10.split("/").at(-1) ?? "";
    const ageGroup = await prisma.ageGroup.findUniqueOrThrow({ where: { id } });
    const structure = competitionStructureSchema.parse(ageGroup.structure);
    expect(structure.stages.map((s) => s.name)).toEqual(["Pools", "Cup and Plate"]);
    const codes = new Set(generateStageFixtures(structure).map((f) => f.code));
    const fixtures = await prisma.fixture.findMany({ where: { ageGroupId: id } });
    expect(fixtures).toHaveLength(48);
    expect(fixtures.every((f) => codes.has(f.code))).toBe(true);
    expect(fixtures.find((f) => f.sequence === 1)?.code).toBe("A-R1-1");
  });

  it("is worked out from the fixtures of a draw locked before structures were stored", async () => {
    const id = u10.split("/").at(-1) ?? "";
    const before = await bracket();
    const { structure } = await prisma.ageGroup.findUniqueOrThrow({ where: { id } });
    await prisma.ageGroup.update({ where: { id }, data: { structure: Prisma.DbNull } });
    try {
      expect(await bracket()).toEqual(before);
    } finally {
      await prisma.ageGroup.update({
        where: { id },
        data: { structure: structure ?? Prisma.DbNull },
      });
    }
  });
});
