import type { NestExpressApplication } from "@nestjs/platform-express";
import {
  deskViewSchema,
  matchGoalsSchema,
  tournamentDetailSchema,
  type DeskFixture,
  type TournamentDetail,
} from "@football/schemas";
import { randomUUID } from "node:crypto";
import request from "supertest";
import type { Agent } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaService } from "../src/database/prisma.service.js";
import { SAME_ORIGIN, createTestUser, deleteTestUsers, signedInAgent } from "./support/app.js";
import { startSeeded } from "./support/seeded.js";

// Goal scorers at the desk (J13; decision 0019).

let app: NestExpressApplication;
let organiser: Agent;
let tournament: TournamentDetail;
const userIds: string[] = [];

beforeAll(async () => {
  const seeded = await startSeeded();
  app = seeded.app;
  organiser = seeded.agent;
  userIds.push(seeded.userId);
  tournament = seeded.tournament;
  await organiser
    .post(`${seeded.ageGroupUrl("U10")}/draw/lock`)
    .set(SAME_ORIGIN)
    .expect(200);
  // One played U10 match, 3-1, whose home team has an invented squad.
  const f = (await desk()).find((x) => x.ageGroupName === "U10" && x.home.id) as DeskFixture;
  await organiser
    .put(`/api/tournaments/${tournament.id}/fixtures/${f.id}/result`)
    .set(SAME_ORIGIN)
    .send({
      saveKey: randomUUID(),
      expectedVersion: f.resultVersion,
      change: { kind: "score", homeGoals: 3, awayGoals: 1 },
    })
    .expect(200);
  const names = ["Ari Example", "Bo Sample", "Cam Placeholder"];
  for (const [i, fullName] of names.entries()) {
    await app.get(PrismaService).player.create({
      data: {
        teamEntryId: f.home.id ?? "",
        fullName,
        birthDate: new Date("2016-05-01"),
        shirtNumber: i + 1,
      },
    });
  }
}, 60_000);

afterAll(async () => {
  await deleteTestUsers(app, userIds);
  await app.close();
});

const url = (f: { id: string }) => `/api/tournaments/${tournament.id}/fixtures/${f.id}/goals`;
const desk = async () =>
  deskViewSchema.parse(
    (await organiser.get(`/api/tournaments/${tournament.id}/desk`).expect(200)).body,
  ).fixtures;
/** The played match whose home team has a squad. */
async function squadMatch() {
  const db = app.get(PrismaService);
  const team = await db.teamEntry.findFirstOrThrow({
    where: { ageGroup: { tournamentId: tournament.id }, players: { some: {} } },
    include: { players: { orderBy: { shirtNumber: "asc" } } },
  });
  const f = (await desk()).find(
    (x) => x.result?.outcome === "PLAYED" && x.home.id === team.id,
  ) as DeskFixture;
  return { team, f, side: "HOME" as const };
}

describe("goal scorers (J13)", () => {
  it("are recorded from the squad, own goals or unknown, and audited", async () => {
    const { team, f, side } = await squadMatch();
    const view = matchGoalsSchema.parse((await organiser.get(url(f)).expect(200)).body);
    const mine = side === "HOME" ? view.home : view.away;
    expect(mine.players.map((p) => p.fullName)).toEqual(team.players.map((p) => p.fullName));
    expect(JSON.stringify(view)).not.toMatch(/birth|passport/i);
    expect(view.goals).toEqual([]);

    const player = team.players[0];
    const goals = [
      { side, kind: "PLAYER", playerId: player?.id },
      ...(mine.goals > 1 ? [{ side, kind: "UNKNOWN" }] : []),
    ];
    const saved = matchGoalsSchema.parse(
      (await organiser.put(url(f)).set(SAME_ORIGIN).send({ goals }).expect(200)).body,
    );
    expect(saved.goals[0]).toEqual({ side, kind: "PLAYER", playerId: player?.id });
    // Saving the same scorers again writes nothing new.
    await organiser.put(url(f)).set(SAME_ORIGIN).send({ goals }).expect(200);
    const audit = await app.get(PrismaService).auditEntry.findMany({
      where: { action: "fixture.goals", entityId: f.id },
    });
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit[0]?.after)).toContain(player?.fullName ?? "?");
  });

  it("refuse more scorers than goals, players from another squad, and matches without a result", async () => {
    const { f, side } = await squadMatch();
    const view = matchGoalsSchema.parse((await organiser.get(url(f)).expect(200)).body);
    const mine = side === "HOME" ? view.home : view.away;
    const other = side === "HOME" ? "AWAY" : "HOME";
    const tooMany = Array.from({ length: mine.goals + 1 }, () => ({ side, kind: "UNKNOWN" }));
    const res = await organiser.put(url(f)).set(SAME_ORIGIN).send({ goals: tooMany }).expect(400);
    expect(res.body.message).toContain(`there cannot be ${mine.goals + 1} scorers`);
    const theirs = side === "HOME" ? view.away : view.home;
    if (theirs.goals > 0) {
      await organiser
        .put(url(f))
        .set(SAME_ORIGIN)
        .send({ goals: [{ side: other, kind: "PLAYER", playerId: mine.players[0]?.id }] })
        .expect(400);
    }
    await organiser
      .put(url(f))
      .set(SAME_ORIGIN)
      .send({ goals: [{ side, kind: "OWN_GOAL", playerId: mine.players[0]?.id }] })
      .expect(400);
    const unplayed = (await desk()).find((x) => !x.result && x.home.id) as DeskFixture;
    await organiser.get(url(unplayed)).expect(409);
  });

  it("are cleared for a side when a correction lowers its goals below its scorers", async () => {
    const { f, side } = await squadMatch();
    const fresh = (await desk()).find((x) => x.id === f.id) as DeskFixture;
    const view = matchGoalsSchema.parse((await organiser.get(url(f)).expect(200)).body);
    const n = (side === "HOME" ? view.home : view.away).goals;
    await organiser
      .put(url(f))
      .set(SAME_ORIGIN)
      .send({ goals: Array.from({ length: n }, () => ({ side, kind: "UNKNOWN" })) })
      .expect(200);
    const result = fresh.result;
    if (!result) throw new Error("played");
    const lower = { ...result, [side === "HOME" ? "homeGoals" : "awayGoals"]: n - 1 };
    await organiser
      .put(`/api/tournaments/${tournament.id}/fixtures/${f.id}/result`)
      .set(SAME_ORIGIN)
      .send({
        saveKey: randomUUID(),
        expectedVersion: fresh.resultVersion,
        change: { kind: "score", homeGoals: lower.homeGoals, awayGoals: lower.awayGoals },
      })
      .expect(200);
    const after = matchGoalsSchema.parse((await organiser.get(url(f)).expect(200)).body);
    expect(after.goals.filter((g) => g.side === side)).toEqual([]);
    const entry = await app.get(PrismaService).auditEntry.findFirst({
      where: { action: "result.correct", entityId: f.id },
      orderBy: { seq: "desc" },
    });
    expect(entry?.after).toMatchObject({ scorersCleared: [side] });
  });

  it("are for the organiser and desk volunteers only", async () => {
    const { f } = await squadMatch();
    const other = await createTestUser(app);
    userIds.push(other.id);
    await (await signedInAgent(app, other.email)).get(url(f)).expect(404);
  });
});

describe("public scorers, statistics and awards (J13)", () => {
  const page = async (path: string) =>
    (await request(app.getHttpServer()).get(path).expect(200)).text;

  it("keep names off the public site until the setting is on", async () => {
    const { team, f } = await squadMatch();
    const ari = team.players[0];
    await organiser
      .put(url(f))
      .set(SAME_ORIGIN)
      .send({ goals: [{ side: "HOME", kind: "PLAYER", playerId: ari?.id }] })
      .expect(200);
    const T = `/t/${tournament.id}`;

    // Off (the default): team statistics only, no names anywhere.
    for (const path of [`${T}/m/${f.id}`, `${T}/stats`]) {
      expect(await page(path)).not.toContain(ari?.fullName ?? "?");
    }
    // The squad is public by name (decision 0018); its goals are not.
    expect(await page(`${T}/team/${team.id}`)).not.toContain("Goal scorers");
    const off = await page(`${T}/stats`);
    expect(off).toContain("Goal scorers are not shown on this site.");
    expect(off).toContain("Most goals scored");
    expect(off).not.toContain("Top scorer");

    // On: the match page, the team page and the top scorers list.
    const info = tournamentDetailSchema.parse(
      (await organiser.get(`/api/tournaments/${tournament.id}`).expect(200)).body,
    ).publicInfo;
    await organiser
      .put(`/api/tournaments/${tournament.id}/public-info`)
      .set(SAME_ORIGIN)
      .send({ ...info, showScorers: true })
      .expect(200);
    expect(await page(`${T}/m/${f.id}`)).toContain(`${ari?.fullName} (1)`);
    expect(await page(`${T}/team/${team.id}`)).toContain("<h2>Goal scorers</h2>");
    const on = await page(`${T}/stats`);
    expect(on).toContain("Top scorer");
    expect(on).toContain(`aria-label="U10 top scorers"`);
    expect(on).toContain(ari?.fullName ?? "?");
    expect(on).toContain("Leaders so far");
    // Birth dates never reach the public site.
    expect(on).not.toContain("2016-05-01");
  });
});
