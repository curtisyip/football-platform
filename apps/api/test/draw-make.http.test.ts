import type { NestExpressApplication } from "@nestjs/platform-express";
import { proposeDraw } from "@football/engine";
import {
  ageGroupChangeResultSchema,
  ageGroupDetailSchema,
  type AgeGroupDetail,
} from "@football/schemas";
import type { Agent } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaService } from "../src/database/prisma.service.js";
import { SAME_ORIGIN, deleteTestUsers } from "./support/app.js";
import { startSeeded } from "./support/seeded.js";

let app: NestExpressApplication;
let agent: Agent;
let prisma: PrismaService;
let url: (ageGroup: string) => string;
const userIds: string[] = [];

beforeAll(async () => {
  const seeded = await startSeeded();
  app = seeded.app;
  agent = seeded.agent;
  url = seeded.ageGroupUrl;
  userIds.push(seeded.userId);
  prisma = app.get(PrismaService);
}, 60_000);

afterAll(async () => {
  await deleteTestUsers(app, userIds);
  await app.close();
});

const detail = async (ageGroup: string): Promise<AgeGroupDetail> =>
  ageGroupDetailSchema.parse((await agent.get(url(ageGroup)).expect(200)).body);

/** The draw as the web app proposes it: confirmed teams into pools of 4. */
function shown(d: AgeGroupDetail, drawNumber: number) {
  const proposal = proposeDraw(
    d.teams
      .filter((t) => t.status === "CONFIRMED")
      .map((t) => ({ id: t.id, name: t.name, seed: t.seed })),
    d.pools.map((p) => ({ name: p.name, capacity: 4 })),
    drawNumber,
  );
  const poolId = new Map(d.pools.map((p) => [p.name, p.id]));
  return {
    proposal,
    body: {
      drawNumber,
      placements: proposal.placements.map((p) => ({
        teamId: p.teamId,
        poolId: poolId.get(p.poolName) ?? "",
      })),
    },
  };
}

const make = (ageGroup: string, body: object) =>
  agent
    .post(`${url(ageGroup)}/draw/make`)
    .set(SAME_ORIGIN)
    .send(body);

describe("the seeded draw (D2; decision 0013)", () => {
  it("places every confirmed team as previewed, by pots, and logs the draw number", async () => {
    const before = await detail("U12");
    expect(before.teams.every((t) => t.poolId === null)).toBe(true);
    const { proposal, body } = shown(before, 4321);
    const res = ageGroupChangeResultSchema.parse((await make("U12", body).expect(200)).body);
    const placed = new Map(res.ageGroup.teams.map((t) => [t.id, t]));
    for (const p of proposal.placements) {
      const team = placed.get(p.teamId);
      expect(res.ageGroup.pools.find((x) => x.id === team?.poolId)?.name).toBe(p.poolName);
      expect(team?.position).toBe(p.position);
    }
    expect(res.ageGroup.teams.filter((t) => t.poolId !== null)).toHaveLength(16);
    const audit = await prisma.auditEntry.findFirstOrThrow({
      where: { action: "draw.make", entityId: before.id },
      orderBy: { seq: "desc" },
    });
    expect(audit.after).toMatchObject({ drawNumber: 4321 });
    // The lock preview is now ready.
    const lock = await agent.get(`${url("U12")}/draw/lock-preview`).expect(200);
    expect(lock.body.problems).toEqual([]);
  });

  it("replaces the current placements, and the same number gives the same draw again", async () => {
    const d = await detail("U11");
    const { body } = shown(d, 7);
    const first = ageGroupChangeResultSchema.parse((await make("U11", body).expect(200)).body);
    const again = ageGroupChangeResultSchema.parse(
      (await make("U11", shown(first.ageGroup, 7).body).expect(200)).body,
    );
    const where = (x: AgeGroupDetail) => x.teams.map((t) => [t.id, t.poolId, t.position]);
    expect(where(again.ageGroup)).toEqual(where(first.ageGroup));
  });

  it("refuses a draw that differs from the one shown, changing nothing", async () => {
    const d = await detail("U11");
    const { body } = shown(d, 99);
    const [a, b] = body.placements;
    if (!a || !b) throw new Error("no placements");
    const tampered = {
      ...body,
      placements: [
        { ...a, poolId: b.poolId },
        { ...b, poolId: a.poolId },
        ...body.placements.slice(2),
      ],
    };
    const res = await make("U11", a.poolId === b.poolId ? { ...body, drawNumber: 100 } : tampered);
    expect(res.status).toBe(409);
    expect(res.body.message).toBe(
      "The teams, seeds or pools changed since this draw was shown. Show the draw again.",
    );
    expect((await detail("U11")).teams).toEqual(d.teams);
  });

  it("refuses a locked draw and a bad draw number", async () => {
    await agent
      .post(`${url("U9")}/draw/lock`)
      .set(SAME_ORIGIN)
      .expect(200);
    const locked = await detail("U9");
    const res = await make("U9", shown(locked, 5).body).expect(409);
    expect(res.body.message).toBe("The U9 draw is locked. Unlock it to make a new draw.");
    const d = await detail("U12");
    await make("U12", { ...shown(d, 5).body, drawNumber: 0 }).expect(400);
    await make("U12", { drawNumber: 5, placements: [] }).expect(400);
  });
});
