import type { NestExpressApplication } from "@nestjs/platform-express";
import {
  ageGroupStandingsSchema,
  deskFixtureSchema,
  deskViewSchema,
  resultConflictSchema,
  resultPreviewSchema,
  resultSaveResponseSchema,
  tournamentSummarySchema,
  type DeskFixture,
  type ResultChange,
} from "@football/schemas";
import { randomUUID } from "node:crypto";
import type { Agent } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaService } from "../src/database/prisma.service.js";
import { SAME_ORIGIN, createTestUser, deleteTestUsers, signedInAgent } from "./support/app.js";
import { startSeeded } from "./support/seeded.js";

let app: NestExpressApplication;
let organiser: Agent;
let desk: Agent;
let stranger: Agent;
let prisma: PrismaService;
let tournamentId: string;
let deskEmail: string;
let ageGroupUrl: (name: string) => string;
const userIds: string[] = [];

beforeAll(async () => {
  const seeded = await startSeeded();
  app = seeded.app;
  organiser = seeded.agent;
  tournamentId = seeded.tournament.id;
  ageGroupUrl = seeded.ageGroupUrl;
  userIds.push(seeded.userId);
  prisma = app.get(PrismaService);
  for (const name of ["U9", "U10"]) {
    await organiser
      .post(`${ageGroupUrl(name)}/draw/lock`)
      .set(SAME_ORIGIN)
      .expect(200);
  }
  const deskUser = await createTestUser(app, "DESK");
  const other = await createTestUser(app);
  userIds.push(deskUser.id, other.id);
  deskEmail = deskUser.email;
  desk = await signedInAgent(app, deskUser.email);
  stranger = await signedInAgent(app, other.email);
}, 60_000);

afterAll(async () => {
  await deleteTestUsers(app, userIds);
  await app.close();
});

const base = () => `/api/tournaments/${tournamentId}`;
const deskView = async (agent: Agent = organiser) =>
  deskViewSchema.parse((await agent.get(`${base()}/desk`).expect(200)).body);
/** Fixtures of one age group's pool, in round order. */
const poolFixtures = async (ageGroup: string, pool: string) =>
  (await deskView()).fixtures.filter((f) => f.ageGroupName === ageGroup && f.poolName === pool);
const save = (
  fixture: Pick<DeskFixture, "id" | "resultVersion">,
  change: ResultChange,
  options: { agent?: Agent; saveKey?: string; expectedVersion?: number } = {},
) =>
  (options.agent ?? organiser)
    .put(`${base()}/fixtures/${fixture.id}/result`)
    .set(SAME_ORIGIN)
    .send({
      saveKey: options.saveKey ?? randomUUID(),
      expectedVersion: options.expectedVersion ?? fixture.resultVersion,
      change,
    });
const score = (homeGoals: number, awayGoals: number): ResultChange => ({
  kind: "score",
  homeGoals,
  awayGoals,
});

describe("desk list (G1)", () => {
  it("lists every fixture of locked age groups, awaiting a result", async () => {
    const view = await deskView();
    expect(view.access).toBe("organiser");
    expect(view.ageGroups.map((a) => a.name)).toEqual(["U9", "U10"]);
    expect(view.fixtures).toHaveLength(96);
    expect(view.fixtures[0]).toMatchObject({
      ageGroupName: "U9",
      poolName: "A",
      label: "Pool A, round 1",
      status: "awaiting",
      resultVersion: 0,
      result: null,
    });
  });
});

describe("entering a result (G2, G5)", () => {
  it("saves two scores, finishes the match and audits it", async () => {
    const [fixture] = await poolFixtures("U9", "B");
    if (!fixture) throw new Error("no fixture");
    const res = resultSaveResponseSchema.parse((await save(fixture, score(2, 1)).expect(200)).body);
    expect(res.replayed).toBe(false);
    expect(res.fixture).toMatchObject({
      status: "finished",
      resultVersion: 1,
      result: { outcome: "PLAYED", forfeitedBy: null, homeGoals: 2, awayGoals: 1 },
    });
    const entry = await prisma.auditEntry.findFirstOrThrow({
      where: { tournamentId, action: "result.enter", entityId: fixture.id },
    });
    expect(entry.before).toEqual({ result: null, version: 0 });
    expect(entry.after).toMatchObject({ result: { homeGoals: 2, awayGoals: 1 }, version: 1 });
  });

  it("applies a save key once: a retry or double tap reports saved and changes nothing", async () => {
    const [, fixture] = await poolFixtures("U9", "B");
    if (!fixture) throw new Error("no fixture");
    const saveKey = randomUUID();
    // Two at once, as a double tap would send them.
    const [a, b] = await Promise.all([
      save(fixture, score(0, 0), { saveKey }),
      save(fixture, score(0, 0), { saveKey }),
    ]);
    const replies = [a, b].map((r) => resultSaveResponseSchema.parse(r.body));
    expect(replies.map((r) => r.replayed).sort()).toEqual([false, true]);
    // And again later, after the first reply was "lost".
    const later = resultSaveResponseSchema.parse(
      (await save(fixture, score(0, 0), { saveKey }).expect(200)).body,
    );
    expect(later).toMatchObject({ replayed: true, fixture: { resultVersion: 1 } });
    expect(
      await prisma.auditEntry.count({ where: { action: "result.enter", entityId: fixture.id } }),
    ).toBe(1);
  });

  it("refuses a save key reused for a different entry", async () => {
    const [, , fixture] = await poolFixtures("U9", "B");
    if (!fixture) throw new Error("no fixture");
    const saveKey = randomUUID();
    await save(fixture, score(1, 0), { saveKey }).expect(200);
    const res = await save(fixture, score(3, 0), { saveKey, expectedVersion: 1 }).expect(409);
    expect(res.body.message).toBe("This save key was already used for a different entry.");
  });

  it("never overwrites a result entered meanwhile: 409 with the current result", async () => {
    const [, , , fixture] = await poolFixtures("U9", "B");
    if (!fixture) throw new Error("no fixture");
    await save(fixture, score(4, 4)).expect(200);
    const res = await save(fixture, score(1, 2), { expectedVersion: 0 }).expect(409);
    const conflict = resultConflictSchema.parse(res.body);
    expect(conflict.fixture.result).toMatchObject({ homeGoals: 4, awayGoals: 4 });
    expect(conflict.message).toMatch(
      /^This match was changed while you were entering it\. It now shows .+ 4-4 .+\./,
    );
  });

  it("refuses impossible scores with 400", async () => {
    const [fixture] = await poolFixtures("U9", "C");
    if (!fixture) throw new Error("no fixture");
    await save(fixture, { kind: "score", homeGoals: -1, awayGoals: 0 }).expect(400);
    await organiser
      .put(`${base()}/fixtures/${fixture.id}/result`)
      .set(SAME_ORIGIN)
      .send({ saveKey: "not-a-uuid", expectedVersion: 0, change: score(1, 0) })
      .expect(400);
  });
});

describe("forfeits (G3; decision 0007 §2)", () => {
  it("award the forfeit score to the other team and mark the match not played", async () => {
    const [fixture] = await poolFixtures("U9", "C");
    if (!fixture) throw new Error("no fixture");
    const res = resultSaveResponseSchema.parse(
      (await save(fixture, { kind: "forfeit", forfeitedBy: "HOME" }).expect(200)).body,
    );
    expect(res.fixture).toMatchObject({
      status: "not-played",
      result: { outcome: "FORFEIT", forfeitedBy: "HOME", homeGoals: 0, awayGoals: 3 },
    });
  });

  it("use the tournament's forfeit score", async () => {
    const t = await organiser.get(base()).expect(200);
    await organiser
      .put(`${base()}/rules`)
      .set(SAME_ORIGIN)
      .send({ ...t.body.rules, forfeitGoals: 5 })
      .expect(200);
    const [, fixture] = await poolFixtures("U9", "C");
    if (!fixture) throw new Error("no fixture");
    const res = resultSaveResponseSchema.parse(
      (await save(fixture, { kind: "forfeit", forfeitedBy: "AWAY" }).expect(200)).body,
    );
    expect(res.fixture.result).toMatchObject({ homeGoals: 5, awayGoals: 0 });
  });
});

describe("corrections (G4)", () => {
  it("preview the standings change, then apply against the previewed version", async () => {
    // U9 Pool D: complete the pool, then turn one result round.
    const fixtures = await poolFixtures("U9", "D");
    for (const f of fixtures) await save(f, score(1, 0)).expect(200);
    const [first] = await poolFixtures("U9", "D");
    if (!first) throw new Error("no fixture");

    const res = await organiser
      .post(`${base()}/fixtures/${first.id}/result-preview`)
      .set(SAME_ORIGIN)
      .send({ change: score(0, 3) })
      .expect(200);
    const preview = resultPreviewSchema.parse(res.body);
    expect(preview).toMatchObject({
      poolName: "D",
      currentVersion: 1,
      before: { homeGoals: 1, awayGoals: 0 },
      after: { homeGoals: 0, awayGoals: 3 },
      completeBefore: true,
      completeAfter: true,
    });
    const moved = preview.standingsChanges.find((c) => c.team.id === first.away.id);
    expect(moved?.after.points).toBe((moved?.before.points ?? 0) + 3);
    // Nothing changed yet.
    expect((await poolFixtures("U9", "D"))[0]?.result).toMatchObject({
      homeGoals: 1,
      awayGoals: 0,
    });

    await save(first, score(0, 3), { expectedVersion: preview.currentVersion }).expect(200);
    const entry = await prisma.auditEntry.findFirstOrThrow({
      where: { action: "result.correct", entityId: first.id },
    });
    expect(entry.before).toMatchObject({ result: { homeGoals: 1, awayGoals: 0 }, version: 1 });
    expect(entry.after).toMatchObject({ result: { homeGoals: 0, awayGoals: 3 }, version: 2 });
  });

  it("clear a wrong entry, making the pool incomplete again", async () => {
    const [first] = await poolFixtures("U9", "D");
    if (!first) throw new Error("no fixture");
    const preview = resultPreviewSchema.parse(
      (
        await organiser
          .post(`${base()}/fixtures/${first.id}/result-preview`)
          .set(SAME_ORIGIN)
          .send({ change: { kind: "clear" } })
          .expect(200)
      ).body,
    );
    expect(preview).toMatchObject({ after: null, completeBefore: true, completeAfter: false });
    const res = resultSaveResponseSchema.parse(
      (await save(first, { kind: "clear" }).expect(200)).body,
    );
    expect(res.fixture).toMatchObject({ status: "awaiting", result: null, resultVersion: 3 });
    await save(res.fixture, { kind: "clear" }).expect(409);
  });
});

describe("kick-off (G3)", () => {
  it("marks a match in progress and back; not once it has a result", async () => {
    const [fixture] = await poolFixtures("U10", "A");
    if (!fixture) throw new Error("no fixture");
    const url = `${base()}/fixtures/${fixture.id}/kick-off`;
    let res = await organiser.put(url).set(SAME_ORIGIN).send({ started: true }).expect(200);
    expect(deskFixtureSchema.parse(res.body)).toMatchObject({ status: "in-progress" });
    res = await organiser.put(url).set(SAME_ORIGIN).send({ started: false }).expect(200);
    expect(deskFixtureSchema.parse(res.body)).toMatchObject({
      status: "awaiting",
      startedAt: null,
    });
    await save(fixture, score(2, 2)).expect(200);
    await organiser.put(url).set(SAME_ORIGIN).send({ started: true }).expect(409);
    expect(
      await prisma.auditEntry.count({
        where: { entityId: fixture.id, action: { startsWith: "fixture.kick-off" } },
      }),
    ).toBe(2);
  });

  it("stops the draw being unlocked once a match has a result (decision 0007 §7)", async () => {
    const res = await organiser
      .post(`${ageGroupUrl("U10")}/draw/unlock`)
      .set(SAME_ORIGIN)
      .expect(409);
    expect(res.body.message).toBe(
      "The draw cannot be unlocked because some matches have kicked off, have a match day or have a result.",
    );
  });
});

describe("standings and tie decisions (H1, H2)", () => {
  it("are derived from results, with a tie the organiser decides once the pool is complete", async () => {
    // U10 Pool B: every match 1-1, so all four teams are level after every tiebreaker.
    const fixtures = await poolFixtures("U10", "B");
    const [firstFive, last] = [fixtures.slice(0, 5), fixtures[5]];
    for (const f of firstFive) await save(f, score(1, 1)).expect(200);
    const url = `${ageGroupUrl("U10")}/standings`;
    let standings = ageGroupStandingsSchema.parse((await organiser.get(url).expect(200)).body);
    let poolB = standings.pools.find((p) => p.poolName === "B");
    expect(poolB?.complete).toBe(false);

    const order = poolB?.rows.map((r) => r.team.id).reverse() ?? [];
    const decide = (agent: Agent) =>
      agent
        .put(`${ageGroupUrl("U10")}/pools/${poolB?.poolId}/tie-decision`)
        .set(SAME_ORIGIN)
        .send({ order });
    const early = await decide(organiser).expect(409);
    expect(early.body.message).toMatch(/^Pool B is not finished yet\./);

    if (!last) throw new Error("no fixture");
    await save(last, score(1, 1)).expect(200);
    standings = ageGroupStandingsSchema.parse((await organiser.get(url).expect(200)).body);
    poolB = standings.pools.find((p) => p.poolName === "B");
    expect(poolB?.complete).toBe(true);
    expect(poolB?.unresolvedTies.map((t) => t.length)).toEqual([4]);

    await decide(desk).expect(404); // no access yet
    const decided = ageGroupStandingsSchema.parse((await decide(organiser).expect(200)).body);
    const after = decided.pools.find((p) => p.poolName === "B");
    expect(after?.rows.map((r) => [r.team.id, r.position, r.separatedBy])).toEqual(
      order.map((id, i) => [id, i + 1, "manual"]),
    );
    expect(after?.unresolvedTies).toEqual([]);
    const entry = await prisma.auditEntry.findFirstOrThrow({
      where: { tournamentId, action: "standings.tie-decision" },
    });
    expect(entry.after).toMatchObject({ pool: "B" });
  });

  it("refuses a decision for teams that are not tied", async () => {
    const standings = ageGroupStandingsSchema.parse(
      (await organiser.get(`${ageGroupUrl("U9")}/standings`).expect(200)).body,
    );
    const poolD = standings.pools.find((p) => p.poolName === "D");
    // Pool D is incomplete since a result was cleared.
    await organiser
      .put(`${ageGroupUrl("U9")}/pools/${poolD?.poolId}/tie-decision`)
      .set(SAME_ORIGIN)
      .send({ order: poolD?.rows.map((r) => r.team.id) })
      .expect(409);
  });
});

describe("shoot-outs in pool matches (decision 0011 §4)", () => {
  const setShootOuts = async (enabled: boolean) => {
    const t = await organiser.get(base()).expect(200);
    await organiser
      .put(`${base()}/rules`)
      .set(SAME_ORIGIN)
      .send({ ...t.body.rules, shootOuts: { ...t.body.rules.shootOuts, enabled } })
      .expect(200);
  };
  const shootOut = (homePenalties: number, awayPenalties: number): ResultChange => ({
    kind: "score",
    homeGoals: 0,
    awayGoals: 0,
    decidedBy: "PENALTIES",
    homePenalties,
    awayPenalties,
  });
  const rowsOf = async () => {
    const url = `${ageGroupUrl("U10")}/standings`;
    const standings = ageGroupStandingsSchema.parse((await organiser.get(url).expect(200)).body);
    return new Map(
      standings.pools.find((p) => p.poolName === "D")?.rows.map((r) => [r.team.id, r]) ?? [],
    );
  };

  it("are refused while the tournament plays draws", async () => {
    const [fixture] = await poolFixtures("U10", "D");
    if (!fixture) throw new Error("no fixture");
    const res = await save(fixture, shootOut(4, 3)).expect(400);
    expect(res.body.message).toBe(
      "Extra time and penalties are recorded only in knockout matches.",
    );
  });

  it("need the shoot-out score for a level match, and score 3 and 0 with the goals as played", async () => {
    await setShootOuts(true);
    try {
      const [first] = await poolFixtures("U10", "D");
      if (!first) throw new Error("no fixture");
      // Start from no result, so the table's change is this match alone.
      const fixture = first.result
        ? resultSaveResponseSchema.parse((await save(first, { kind: "clear" }).expect(200)).body)
            .fixture
        : first;
      const level = await save(fixture, score(1, 1)).expect(400);
      expect(level.body.message).toBe(
        "A level pool match goes to a shoot-out: enter the shoot-out score.",
      );
      const before = await rowsOf();
      const res = resultSaveResponseSchema.parse(
        (await save(fixture, shootOut(3, 4)).expect(200)).body,
      );
      expect(res.fixture.result).toMatchObject({
        homeGoals: 0,
        awayGoals: 0,
        decidedBy: "PENALTIES",
        homePenalties: 3,
        awayPenalties: 4,
      });
      const after = await rowsOf();
      const delta = (id: string | null) => {
        const [b, a] = [before.get(id ?? ""), after.get(id ?? "")];
        return a && b
          ? {
              points: a.points - b.points,
              won: a.won - b.won,
              lost: a.lost - b.lost,
              goalsFor: a.goalsFor - b.goalsFor,
            }
          : null;
      };
      expect(delta(fixture.away.id)).toEqual({ points: 3, won: 1, lost: 0, goalsFor: 0 });
      expect(delta(fixture.home.id)).toEqual({ points: 0, won: 0, lost: 1, goalsFor: 0 });
      const view = await deskView();
      expect(view.tournament.poolShootOuts).toBe(true);
      // The public team page names the shoot-out winner, since the score is level.
      const page = await organiser.get(`/t/${tournamentId}/team/${fixture.away.id}`).expect(200);
      expect(page.text).toContain("won 4–3 on penalties");
      expect(page.text).not.toContain("3–4 on penalties");
    } finally {
      await setShootOuts(false);
    }
  });
});

describe("desk volunteers (A2; decision 0007 §1)", () => {
  it("are given access by email, and can then score but not set up", async () => {
    await organiser
      .post(`${base()}/desk-access`)
      .set(SAME_ORIGIN)
      .send({ email: "nobody@example.test" })
      .expect(409);
    const res = await organiser
      .post(`${base()}/desk-access`)
      .set(SAME_ORIGIN)
      .send({ email: deskEmail })
      .expect(201);
    expect(res.body.deskVolunteers).toEqual([expect.objectContaining({ email: deskEmail })]);

    const list = (await desk.get("/api/tournaments").expect(200)).body.map((t: unknown) =>
      tournamentSummarySchema.parse(t),
    );
    expect(list.map((t: { id: string; access: string }) => [t.id, t.access])).toEqual([
      [tournamentId, "desk"],
    ]);
    const view = await deskView(desk);
    expect(view.access).toBe("desk");
    const fixture = view.fixtures.find((f) => f.ageGroupName === "U10" && f.poolName === "C");
    if (!fixture) throw new Error("no fixture");
    await save(fixture, score(3, 2), { agent: desk }).expect(200);
    await desk
      .put(`${base()}/fixtures/${fixture.id}/kick-off`)
      .set(SAME_ORIGIN)
      .send({ started: true })
      .expect(409);

    // Setup stays with the organiser.
    await desk.get(base()).expect(404);
    await desk.put(`${base()}/rules`).set(SAME_ORIGIN).send({}).expect(400);
    await desk
      .post(`${ageGroupUrl("U11")}/draw/lock`)
      .set(SAME_ORIGIN)
      .expect(404);
    const standings = await desk.get(`${ageGroupUrl("U10")}/standings`).expect(200);
    const poolB = ageGroupStandingsSchema
      .parse(standings.body)
      .pools.find((p) => p.poolName === "B");
    const tie = await desk
      .put(`${ageGroupUrl("U10")}/pools/${poolB?.poolId}/tie-decision`)
      .set(SAME_ORIGIN)
      .send({ order: poolB?.rows.map((r) => r.team.id) })
      .expect(403);
    expect(tie.body.message).toBe("Only the organiser can do this.");
  });

  it("refuses organiser accounts and duplicates, and loses access when removed", async () => {
    const t = await organiser.get(base()).expect(200);
    const deskId = t.body.deskVolunteers[0].id;
    await organiser
      .post(`${base()}/desk-access`)
      .set(SAME_ORIGIN)
      .send({ email: deskEmail })
      .expect(409);
    await organiser.delete(`${base()}/desk-access/${deskId}`).set(SAME_ORIGIN).expect(200);
    await desk.get(`${base()}/desk`).expect(404);
    expect(
      await prisma.auditEntry.count({
        where: { tournamentId, action: { startsWith: "desk-access." } },
      }),
    ).toBe(2);
  });
});

describe("other organisers (A3)", () => {
  it("get 404 from every desk route", async () => {
    const [fixture] = await poolFixtures("U9", "A");
    if (!fixture) throw new Error("no fixture");
    await stranger.get(`${base()}/desk`).expect(404);
    await save(fixture, score(1, 0), { agent: stranger }).expect(404);
    await stranger
      .post(`${base()}/fixtures/${fixture.id}/result-preview`)
      .set(SAME_ORIGIN)
      .send({ change: score(1, 0) })
      .expect(404);
    await stranger
      .put(`${base()}/fixtures/${fixture.id}/kick-off`)
      .set(SAME_ORIGIN)
      .send({ started: true })
      .expect(404);
    await stranger.get(`${ageGroupUrl("U9")}/standings`).expect(404);
    await stranger
      .post(`${base()}/desk-access`)
      .set(SAME_ORIGIN)
      .send({ email: deskEmail })
      .expect(404);
  });
});
