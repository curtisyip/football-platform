import type { NestExpressApplication } from "@nestjs/platform-express";
import { clubListSchema, type TournamentDetail } from "@football/schemas";
import request from "supertest";
import type { Agent } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaService } from "../src/database/prisma.service.js";
import { SAME_ORIGIN, createTestUser, deleteTestUsers, signedInAgent } from "./support/app.js";
import { startSeeded } from "./support/seeded.js";

// Club logos by link (J12; decision 0019): set by the organiser, shown on the public site.

let app: NestExpressApplication;
let organiser: Agent;
let tournament: TournamentDetail;
const userIds: string[] = [];
const LOGO = "https://club.example.nz/badge.png";

beforeAll(async () => {
  const seeded = await startSeeded();
  app = seeded.app;
  organiser = seeded.agent;
  userIds.push(seeded.userId);
  tournament = seeded.tournament;
}, 60_000);

afterAll(async () => {
  await deleteTestUsers(app, userIds);
  await app.close();
});

const clubs = async () =>
  clubListSchema.parse((await organiser.get("/api/clubs").expect(200)).body);

describe("club logos (J12)", () => {
  it("are saved, audited for the tournament, and shown on the public pages", async () => {
    const club = (await clubs()).find((c) => c.teamCount > 0);
    if (!club) throw new Error("The seed has clubs with teams");
    expect(club.logoUrl).toBeNull();

    const res = await organiser
      .put(`/api/clubs/${club.id}/logo`)
      .set(SAME_ORIGIN)
      .send({ logoUrl: ` ${LOGO} ` })
      .expect(200);
    expect(clubListSchema.parse(res.body).find((c) => c.id === club.id)?.logoUrl).toBe(LOGO);

    const audit = await app.get(PrismaService).auditEntry.findMany({
      where: { action: "club.logo", entityId: club.id },
    });
    expect(audit.map((a) => a.tournamentId)).toEqual([tournament.id]);
    expect(audit[0]?.after).toEqual({ name: club.name, logoUrl: LOGO });

    const team = await app
      .get(PrismaService)
      .teamEntry.findFirstOrThrow({ where: { clubId: club.id } });
    const page = await request(app.getHttpServer())
      .get(`/t/${tournament.id}/team/${team.id}`)
      .expect(200);
    expect(page.text).toContain(
      `<img src="${LOGO}" alt="" width="30" height="30" loading="lazy" decoding="async" referrerpolicy="no-referrer">`,
    );

    // Saving the same link again changes nothing; a blank clears it.
    await organiser.put(`/api/clubs/${club.id}/logo`).set(SAME_ORIGIN).send({ logoUrl: LOGO });
    const cleared = await organiser
      .put(`/api/clubs/${club.id}/logo`)
      .set(SAME_ORIGIN)
      .send({ logoUrl: "" })
      .expect(200);
    expect(clubListSchema.parse(cleared.body).find((c) => c.id === club.id)?.logoUrl).toBeNull();
    expect(
      await app.get(PrismaService).auditEntry.count({
        where: { action: "club.logo", entityId: club.id },
      }),
    ).toBe(2);
  });

  it("refuse links that are not https, and other organisers' clubs", async () => {
    const club = (await clubs())[0];
    if (!club) throw new Error("The seed has clubs");
    for (const logoUrl of [
      "http://club.example.nz/a.png",
      'https://x.nz/"onerror="',
      "javascript:x",
    ]) {
      await organiser
        .put(`/api/clubs/${club.id}/logo`)
        .set(SAME_ORIGIN)
        .send({ logoUrl })
        .expect(400);
    }
    const other = await createTestUser(app);
    userIds.push(other.id);
    const stranger = await signedInAgent(app, other.email);
    await stranger
      .put(`/api/clubs/${club.id}/logo`)
      .set(SAME_ORIGIN)
      .send({ logoUrl: LOGO })
      .expect(404);
    const desk = await createTestUser(app, "DESK");
    userIds.push(desk.id);
    await (
      await signedInAgent(app, desk.email)
    )
      .put(`/api/clubs/${club.id}/logo`)
      .set(SAME_ORIGIN)
      .send({ logoUrl: LOGO })
      .expect(403);
  });
});
