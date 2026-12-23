import type { NestExpressApplication } from "@nestjs/platform-express";
import {
  managedTeamListSchema,
  squadOverviewSchema,
  squadAccountResultSchema,
  squadSchema,
  type TournamentDetail,
} from "@football/schemas";
import { randomUUID } from "node:crypto";
import request from "supertest";
import type { Agent } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaService } from "../src/database/prisma.service.js";
import { SAME_ORIGIN, createTestUser, deleteTestUsers, signedInAgent } from "./support/app.js";
import { startSeeded } from "./support/seeded.js";

// Team managers and players (A4, P1 to P4; decision 0018).

let app: NestExpressApplication;
let organiser: Agent;
let tournament: TournamentDetail;
let ageGroupUrl: (name: string) => string;
let teamId: string;
let otherTeamId: string;
const userIds: string[] = [];
const managerEmails: string[] = [];

const squadUrl = (id = teamId) => `/api/teams/${id}`;
const newEmail = () => {
  const email = `manager-${randomUUID()}@example.test`;
  managerEmails.push(email);
  return email;
};
const PLAYER = {
  fullName: "Aroha Smith",
  birthDate: "2016-04-02",
  shirtNumber: 7,
  passportNumber: "NZF123456",
  passportExpiry: "2030-01-01",
};

async function signInWith(email: string, password: string) {
  const agent = request.agent(app.getHttpServer());
  await agent.post("/api/auth/sign-in").set(SAME_ORIGIN).send({ email, password }).expect(200);
  return agent;
}

async function addManager(email = newEmail(), id = teamId) {
  const res = await organiser
    .post(`${squadUrl(id)}/managers`)
    .set(SAME_ORIGIN)
    .send({ name: "Pat Manager", email })
    .expect(201);
  return { email, ...squadAccountResultSchema.parse(res.body) };
}

beforeAll(async () => {
  const seeded = await startSeeded();
  app = seeded.app;
  organiser = seeded.agent;
  tournament = seeded.tournament;
  ageGroupUrl = seeded.ageGroupUrl;
  userIds.push(seeded.userId);
  const u10 = (await organiser.get(ageGroupUrl("U10")).expect(200)).body as {
    teams: { id: string }[];
  };
  teamId = u10.teams[0]!.id;
  otherTeamId = u10.teams[1]!.id;
}, 60_000);

afterAll(async () => {
  const prisma = app.get(PrismaService);
  const managers = await prisma.user.findMany({
    where: { email: { in: managerEmails } },
    select: { id: true },
  });
  await deleteTestUsers(app, [...userIds, ...managers.map((m) => m.id)]);
  await app.close();
});

describe("team managers (A4)", () => {
  it("are created by the organiser with a one-time password, and see only their teams", async () => {
    const added = await addManager();
    expect(added.password).toMatch(/^[a-z2-9]{5}(-[a-z2-9]{5}){3}$/);
    expect(added.squad.managers).toEqual([
      expect.objectContaining({ name: "Pat Manager", email: added.email, canResetPassword: true }),
    ]);

    const manager = await signInWith(added.email, added.password!);
    const me = await manager.get("/api/auth/me").expect(200);
    expect(me.body.role).toBe("TEAM_MANAGER");
    const teams = managedTeamListSchema.parse(
      (await manager.get("/api/my/teams").expect(200)).body,
    );
    expect(teams.map((t) => t.id)).toEqual([teamId]);

    const squad = squadSchema.parse((await manager.get(squadUrl()).expect(200)).body);
    expect(squad.access).toBe("manager");
    expect(squad.managers).toEqual([]);

    // Nothing else in the tournament.
    await manager.get(squadUrl(otherTeamId)).expect(404);
    await manager.get(`/api/tournaments/${tournament.id}`).expect(404);
    await manager.get(ageGroupUrl("U10")).expect(404);
    expect((await manager.get("/api/tournaments").expect(200)).body).toEqual([]);
    await manager
      .post("/api/tournaments")
      .set(SAME_ORIGIN)
      .send({ name: "Mine", startDate: "2027-01-01", endDate: "2027-01-02" })
      .expect(403);
    await manager
      .post(`${squadUrl()}/managers`)
      .set(SAME_ORIGIN)
      .send({ name: "Another", email: newEmail() })
      .expect(403);

    const audit = await app.get(PrismaService).auditEntry.findMany({
      where: { tournamentId: tournament.id, action: "team-manager.grant" },
    });
    expect(JSON.stringify(audit.map((a) => [a.before, a.after]))).not.toContain(added.email);
  });

  it("reuses an existing manager account without showing a password, and refuses other roles", async () => {
    const first = await addManager();
    const again = await addManager(first.email, otherTeamId);
    expect(again.password).toBeNull();

    const desk = await createTestUser(app, "DESK");
    userIds.push(desk.id);
    const res = await organiser
      .post(`${squadUrl()}/managers`)
      .set(SAME_ORIGIN)
      .send({ name: "Desk", email: desk.email })
      .expect(409);
    expect(res.body.message).toContain("already a desk account");

    await organiser
      .post(`${squadUrl()}/managers`)
      .set(SAME_ORIGIN)
      .send({ name: "Pat", email: first.email })
      .expect(409);
  });

  it("get a new password from the organiser, unless another organiser relies on them", async () => {
    const added = await addManager();
    const userId = added.squad.managers.find((m) => m.email === added.email)!.id;
    const old = await signInWith(added.email, added.password!);

    const reset = await organiser
      .post(`${squadUrl()}/managers/${userId}/password`)
      .set(SAME_ORIGIN)
      .expect(200);
    expect(reset.body.password).not.toBe(added.password);
    await old.get("/api/auth/me").expect(401);
    await signInWith(added.email, reset.body.password as string);

    // A second organiser gives the same manager a team.
    const other = await createTestUser(app);
    userIds.push(other.id);
    const otherAgent = await signedInAgent(app, other.email);
    const t = await otherAgent
      .post("/api/tournaments")
      .set(SAME_ORIGIN)
      .send({ name: "Other Cup", startDate: "2027-02-01", endDate: "2027-02-02" })
      .expect(201);
    const ag = await otherAgent
      .post(`/api/tournaments/${t.body.id}/age-groups`)
      .set(SAME_ORIGIN)
      .send({ name: "U9" })
      .expect(201);
    const ageGroupId = (ag.body.ageGroups as { id: string }[])[0]!.id;
    const team = await otherAgent
      .post(`/api/tournaments/${t.body.id}/age-groups/${ageGroupId}/teams`)
      .set(SAME_ORIGIN)
      .send({ name: "Other FC", clubName: "Other FC" })
      .expect(201);
    const otherTeam = (team.body.ageGroup.teams as { id: string }[])[0]!.id;
    await otherAgent
      .post(`/api/teams/${otherTeam}/managers`)
      .set(SAME_ORIGIN)
      .send({ name: "Pat", email: added.email })
      .expect(201);
    // The other organiser cannot see this organiser's team.
    await otherAgent.get(squadUrl()).expect(404);

    const squad = squadSchema.parse((await organiser.get(squadUrl()).expect(200)).body);
    expect(squad.managers.find((m) => m.id === userId)?.canResetPassword).toBe(false);
    await organiser.post(`${squadUrl()}/managers/${userId}/password`).set(SAME_ORIGIN).expect(409);
  });

  it("lose access when removed", async () => {
    const added = await addManager(newEmail(), otherTeamId);
    const manager = await signInWith(added.email, added.password!);
    const userId = added.squad.managers.find((m) => m.email === added.email)!.id;
    await organiser
      .delete(`${squadUrl(otherTeamId)}/managers/${userId}`)
      .set(SAME_ORIGIN)
      .expect(200);
    await manager.get(squadUrl(otherTeamId)).expect(404);
  });
});

describe("players (P1 to P4)", () => {
  it("are added by a manager, checked by the organiser, and the check clears on new passport details", async () => {
    const added = await addManager();
    const manager = await signInWith(added.email, added.password!);

    const one = squadSchema.parse(
      (await manager.post(`${squadUrl()}/players`).set(SAME_ORIGIN).send(PLAYER).expect(201)).body,
    );
    const player = one.players.find((p) => p.fullName === PLAYER.fullName)!;
    expect(player).toMatchObject({ ...PLAYER, passportCheckedAt: null });

    // Shirt numbers are unique in a team.
    const clash = await manager
      .post(`${squadUrl()}/players`)
      .set(SAME_ORIGIN)
      .send({ ...PLAYER, fullName: "Ben Jones" })
      .expect(409);
    expect(clash.body.message).toBe("Shirt 7 is already taken in this team.");

    // Only the organiser checks passports.
    const check = `${squadUrl()}/players/${player.id}/passport-check`;
    await manager.put(check).set(SAME_ORIGIN).send({ checked: true }).expect(403);
    const checked = squadSchema.parse(
      (await organiser.put(check).set(SAME_ORIGIN).send({ checked: true }).expect(200)).body,
    );
    expect(checked.players.find((p) => p.id === player.id)?.passportCheckedAt).not.toBeNull();

    // Same passport: still checked. New passport: needs checking again.
    const same = squadSchema.parse(
      (
        await manager
          .patch(`${squadUrl()}/players/${player.id}`)
          .set(SAME_ORIGIN)
          .send({ ...PLAYER, shirtNumber: 8 })
          .expect(200)
      ).body,
    );
    expect(same.players.find((p) => p.id === player.id)?.passportCheckedAt).not.toBeNull();
    const changed = squadSchema.parse(
      (
        await manager
          .patch(`${squadUrl()}/players/${player.id}`)
          .set(SAME_ORIGIN)
          .send({ ...PLAYER, shirtNumber: 8, passportNumber: "NZF999" })
          .expect(200)
      ).body,
    );
    expect(changed.players.find((p) => p.id === player.id)?.passportCheckedAt).toBeNull();

    // Children's details never reach the audit log by value.
    const audit = await app.get(PrismaService).auditEntry.findMany({
      where: { entityType: "player", entityId: player.id },
      orderBy: { seq: "asc" },
    });
    expect(audit.map((a) => a.action)).toEqual([
      "player.create",
      "player.passport-check",
      "player.update",
      "player.update",
    ]);
    const logged = JSON.stringify(audit.map((a) => [a.before, a.after]));
    for (const secret of ["Aroha", "2016-04-02", "NZF123456", "NZF999", "2030-01-01"]) {
      expect(logged).not.toContain(secret);
    }
    expect(audit[0]?.after).toMatchObject({ shirtNumber: 7, passportChecked: false });
  });

  it("show only names and shirt numbers on the public team page", async () => {
    await organiser
      .post(`${squadUrl()}/players`)
      .set(SAME_ORIGIN)
      .send({ fullName: "Mere <Tane>", birthDate: "2016-09-09", passportNumber: "SECRET42" })
      .expect(201);
    const page = await request(app.getHttpServer())
      .get(`/t/${tournament.id}/team/${teamId}`)
      .expect(200);
    expect(page.text).toContain('<h2>Squad</h2><ul class="squad">');
    expect(page.text).toContain('<li><span class="no">8</span>Aroha Smith</li>');
    expect(page.text).toContain('<li><span class="no"></span>Mere &lt;Tane&gt;</li>');
    expect(page.text).not.toContain("SECRET42");
    expect(page.text).not.toContain("2016-09-09");
    expect(page.text).not.toContain("NZF");
  });

  it("warn about passports and the age group's cut-off, without blocking", async () => {
    const u10 = tournament.ageGroups.find((a) => a.name === "U10")!;
    await organiser
      .patch(`/api/tournaments/${tournament.id}/age-groups/${u10.id}`)
      .set(SAME_ORIGIN)
      .send({
        name: "U10",
        teamCap: u10.teamCap,
        standingsPublic: true,
        bornOnOrAfter: "2017-01-01",
      })
      .expect(200);
    const res = await organiser
      .post(`${squadUrl(otherTeamId)}/players`)
      .set(SAME_ORIGIN)
      .send({
        fullName: "Old Timer",
        birthDate: "2015-06-01",
        passportNumber: "P1",
        passportExpiry: "2000-01-01",
      })
      .expect(201);
    const squad = squadSchema.parse(res.body);
    expect(squad.team.ageGroup.bornOnOrAfter).toBe("2017-01-01");
    expect(squad.warnings.map((w) => w.code).sort()).toEqual([
      "born-too-early",
      "passport-expires",
    ]);
  });

  it("are removed by a manager, and a removed player is audited without their name", async () => {
    const squad = squadSchema.parse((await organiser.get(squadUrl(otherTeamId)).expect(200)).body);
    const player = squad.players[0]!;
    const after = squadSchema.parse(
      (
        await organiser
          .delete(`${squadUrl(otherTeamId)}/players/${player.id}`)
          .set(SAME_ORIGIN)
          .expect(200)
      ).body,
    );
    expect(after.players.find((p) => p.id === player.id)).toBeUndefined();
    const entry = await app.get(PrismaService).auditEntry.findFirst({
      where: { action: "player.delete", entityId: player.id },
    });
    expect(JSON.stringify(entry?.before)).not.toContain(player.fullName);
  });

  it("refuse fields outside the schema and bad values", async () => {
    await organiser
      .post(`${squadUrl()}/players`)
      .set(SAME_ORIGIN)
      .send({ fullName: "", birthDate: "2016-01-01" })
      .expect(400);
    await organiser
      .post(`${squadUrl()}/players`)
      .set(SAME_ORIGIN)
      .send({ fullName: "A", birthDate: "2016-01-01", shirtNumber: 100 })
      .expect(400);
    await organiser
      .post(`${squadUrl()}/players`)
      .set(SAME_ORIGIN)
      .send({ fullName: "A", birthDate: "not a date" })
      .expect(400);
  });
});

describe("squads overview (P2, P3)", () => {
  it("lists every team's passport checks and warnings for the organiser only", async () => {
    const u12 = (await organiser.get(ageGroupUrl("U12")).expect(200)).body as {
      teams: { id: string; name: string }[];
    };
    const team = u12.teams[0]!;
    const add = async (body: object) =>
      squadSchema.parse(
        (
          await organiser
            .post(`${squadUrl(team.id)}/players`)
            .set(SAME_ORIGIN)
            .send(body)
            .expect(201)
        ).body,
      );
    const squad = await add({ ...PLAYER, fullName: "Checked Player", shirtNumber: 1 });
    await organiser
      .put(`${squadUrl(team.id)}/players/${squad.players[0]!.id}/passport-check`)
      .set(SAME_ORIGIN)
      .send({ checked: true })
      .expect(200);
    await add({ ...PLAYER, fullName: "Unchecked Player", shirtNumber: 2 });
    await add({
      ...PLAYER,
      fullName: "No Passport",
      shirtNumber: 3,
      passportNumber: null,
      passportExpiry: null,
    });

    const url = `/api/tournaments/${tournament.id}/squads`;
    const overview = squadOverviewSchema.parse((await organiser.get(url).expect(200)).body);
    expect(overview.ageGroups.map((a) => a.name)).toEqual(tournament.ageGroups.map((a) => a.name));
    const row = overview.ageGroups
      .find((a) => a.name === "U12")!
      .teams.find((t) => t.id === team.id);
    expect(row).toMatchObject({
      name: team.name,
      players: 3,
      passportsChecked: 1,
      passportsToCheck: 1,
      warnings: [expect.objectContaining({ code: "no-passport" })],
    });
    // Passport numbers stay on the team page.
    expect(JSON.stringify(overview)).not.toContain(PLAYER.passportNumber);

    const { email, password } = await addManager(newEmail(), team.id);
    const manager = await signInWith(email, password!);
    await manager.get(url).expect(404);
    const stranger = await createTestUser(app);
    userIds.push(stranger.id);
    await (await signedInAgent(app, stranger.email)).get(url).expect(404);
  });
});
