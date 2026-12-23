import type { NestExpressApplication } from "@nestjs/platform-express";
import {
  deskViewSchema,
  tournamentDetailSchema,
  type DeskFixture,
  type TournamentDetail,
} from "@football/schemas";
import { randomUUID } from "node:crypto";
import request from "supertest";
import type { Agent } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaService } from "../src/database/prisma.service.js";
import { SAME_ORIGIN, deleteTestUsers } from "./support/app.js";
import { startSeeded } from "./support/seeded.js";

// The public site (J1 to J3, J5 to J7, J9; decision 0009), on the seeded tournament.

let app: NestExpressApplication;
let organiser: Agent;
let prisma: PrismaService;
let tournament: TournamentDetail;
let ageGroupUrl: (name: string) => string;
const userIds: string[] = [];

const T = () => `/t/${tournament.id}`;
const ageGroupId = (name: string) => tournament.ageGroups.find((a) => a.name === name)?.id ?? "";
const get = (path: string, status = 200) => request(app.getHttpServer()).get(path).expect(status);
const desk = async () =>
  deskViewSchema.parse(
    (await organiser.get(`/api/tournaments/${tournament.id}/desk`).expect(200)).body,
  ).fixtures;
const save = (f: DeskFixture, homeGoals: number, awayGoals: number) =>
  organiser
    .put(`/api/tournaments/${tournament.id}/fixtures/${f.id}/result`)
    .set(SAME_ORIGIN)
    .send({
      saveKey: randomUUID(),
      expectedVersion: f.resultVersion,
      change: { kind: "score", homeGoals, awayGoals },
    })
    .expect(200);

beforeAll(async () => {
  const seeded = await startSeeded();
  app = seeded.app;
  organiser = seeded.agent;
  ageGroupUrl = seeded.ageGroupUrl;
  userIds.push(seeded.userId);
  prisma = app.get(PrismaService);
  await organiser
    .post(`${ageGroupUrl("U10")}/draw/lock`)
    .set(SAME_ORIGIN)
    .expect(200);
  tournament = tournamentDetailSchema.parse(
    (await organiser.get(`/api/tournaments/${seeded.tournament.id}`).expect(200)).body,
  );
}, 60_000);

afterAll(async () => {
  await deleteTestUsers(app, userIds);
  await app.close();
});

describe("public pages (J1, J7)", () => {
  it("serve the tournament home without login, with the public cache policy", async () => {
    const res = await get(T());
    expect(res.headers["content-type"]).toBe("text/html; charset=utf-8");
    expect(res.headers["cache-control"]).toBe("public, max-age=0");
    expect(res.headers["cdn-cache-control"]).toBe(
      "max-age=30, stale-while-revalidate=30, stale-if-error=86400",
    );
    expect(res.text).toContain(`<h1>${tournament.name}</h1>`);
    for (const name of ["U9", "U10", "U11", "U12"]) {
      expect(res.text).toContain(`<a href="${T()}/a/${ageGroupId(name)}">${name}</a>`);
    }
    expect(res.text).toContain('<meta name="robots" content="noindex">');
    expect(res.text).toMatch(/Last updated <time datetime="[^"]+">[^<]+NZ[DS]T<\/time>/);
    expect(res.text).toContain(`<a class="refresh" href="${T()}">Refresh</a>`);
    // One deferred script, an enhancement for "follow my teams" (decision 0019); pages work without it.
    expect(res.text.match(/<script/g)).toHaveLength(1);
    const js = /<script src="(\/static\/js\/site-[0-9a-f]{12}\.js)" defer><\/script>/.exec(
      res.text,
    )?.[1];
    expect(js).toBeDefined();
    const script = await get(js!);
    expect(script.headers["content-type"]).toMatch(/^text\/javascript/);
    expect(script.headers["cache-control"]).toContain("immutable");
    expect(script.text).toContain("localStorage");
    await request(app.getHttpServer()).get("/static/js/site-000000000000.js").expect(404);
    // One shared stylesheet, named by its hash and kept for a year (decision 0019).
    const sheet = /<link rel="stylesheet" href="(\/static\/css\/site-[0-9a-f]{12}\.css)">/.exec(
      res.text,
    )?.[1];
    expect(sheet).toBeDefined();
    const css = await get(sheet!);
    expect(css.headers["content-type"]).toMatch(/^text\/css/);
    expect(css.headers["cache-control"]).toContain("immutable");
    expect(css.text).toContain('"Segoe UI"');
    await request(app.getHttpServer()).get("/static/css/site-000000000000.css").expect(404);
  });

  it("never show contact details (N11)", async () => {
    const contacts = await prisma.teamEntry.findMany({
      where: { ageGroup: { tournamentId: tournament.id }, contactEmail: { not: null } },
      select: { id: true, contactEmail: true, contactPhone: true },
    });
    expect(contacts.length).toBeGreaterThan(0);
    const pages = [T(), `${T()}/fixtures`, `${T()}/a/${ageGroupId("U10")}`];
    pages.push(...contacts.slice(0, 3).map((c) => `${T()}/team/${c.id}`));
    for (const path of pages) {
      const text = (await get(path)).text;
      for (const c of contacts) {
        expect(text).not.toContain(c.contactEmail);
        if (c.contactPhone) expect(text).not.toContain(c.contactPhone);
      }
    }
  });

  it("say when an age group's draw has not been made", async () => {
    const res = await get(`${T()}/a/${ageGroupId("U12")}`);
    expect(res.text).toContain("The draw has not been made yet.");
  });

  it("show a locked age group's pools, standings, Cup and Plate", async () => {
    const res = await get(`${T()}/a/${ageGroupId("U10")}`);
    expect(res.text).toContain('aria-label="Pool A standings"');
    expect(res.text).toContain(`href="${T()}/a/${ageGroupId("U10")}/cup">Cup</a>`);
    expect(res.text).toContain(`href="${T()}/a/${ageGroupId("U10")}/plate">Plate</a>`);

    const cup = await get(`${T()}/a/${ageGroupId("U10")}/cup`);
    expect(cup.text).toContain('<span class="ph">1st in Pool A</span>');
    expect(cup.text).toContain('<span class="ph">Winner Cup QF1</span>');
    expect(cup.text).toContain("<h1>U10 Cup</h1>");
  });

  it("tell open pages when anything changed, through a tiny CDN-cached check (J9)", async () => {
    const before = await get(`${T()}/version`);
    expect(before.headers["content-type"]).toMatch(/^application\/json/);
    expect(before.headers["cdn-cache-control"]).toBe(
      "max-age=15, stale-while-revalidate=15, stale-if-error=86400",
    );
    const { version } = before.body as { version: string };
    expect((await get(T())).text).toContain(`data-v="${version}"`);

    const f = (await desk()).find((x) => x.ageGroupName === "U10" && !x.result) as DeskFixture;
    await save(f, 1, 0);
    const after = (await get(`${T()}/version`)).body as { version: string };
    expect(after.version).not.toBe(version);
    expect((await get(T())).text).toContain(`data-v="${after.version}"`);
    await get("/t/00000000-0000-4000-8000-000000000000/version", 404);
  });

  it("show a pool's matches and results as they are entered (N6)", async () => {
    const poolA = (await desk()).filter((f) => f.ageGroupName === "U10" && f.poolName === "A");
    const first = poolA[0] as DeskFixture;
    await save(first, 3, 1);
    const pools = await prisma.pool.findMany({ where: { ageGroupId: ageGroupId("U10") } });
    const a = pools.find((p) => p.name === "A");
    const res = await get(`${T()}/a/${ageGroupId("U10")}/pool/${a?.id}`);
    expect(res.text).toContain("<h1>U10 Pool A</h1>");
    expect(res.text).toContain(`>${first.home.name}</a></span><span class="sc">3</span>`);
    expect(res.text).toMatch(/<div class="side win">[^]*?<span class="sc">3<\/span>/);
    expect(res.text).toContain("Positions are provisional");
  });

  it("hide standings where the age group keeps them private, but keep scores (J6)", async () => {
    await organiser
      .patch(ageGroupUrl("U10"))
      .set(SAME_ORIGIN)
      .send({ name: "U10", teamCap: 16, standingsPublic: false })
      .expect(200);
    const res = await get(`${T()}/a/${ageGroupId("U10")}`);
    expect(res.text).not.toContain("standings");
    const first = (await desk()).find((f) => f.ageGroupName === "U10" && f.result) as DeskFixture;
    const team = await get(`${T()}/team/${first.home.id}`);
    expect(team.text).not.toContain("standings");
    expect(team.text).toContain(`<span class="sc">3</span>`);
    await organiser
      .patch(ageGroupUrl("U10"))
      .set(SAME_ORIGIN)
      .send({ name: "U10", teamCap: 16, standingsPublic: true })
      .expect(200);
  });

  it("list every match on the matches page", async () => {
    const res = await get(`${T()}/fixtures`);
    expect(res.text).toContain("Times and pitches have not been published yet.");
    // One table row per match, each linked to its match page (J10).
    expect(res.text.match(/<td class="sc"><a href="[^"]+\/m\//g)).toHaveLength(48); // U10: 24 pool + 24 bracket
  });

  it("filter the matches by age group, and ignore filters that are not ids", async () => {
    const u10 = ageGroupId("U10");
    const res = await get(`${T()}/fixtures?ageGroup=${u10}&pitch=x`);
    expect(res.text).toContain(`<option value="${u10}" selected>U10</option>`);
    expect(res.text.match(/<td class="sc">/g)).toHaveLength(48);
    const other = await get(`${T()}/fixtures?ageGroup=00000000-0000-4000-8000-000000000000`);
    expect(other.text).toContain("No matches match these filters.");
  });

  it("show a match on its own page, with the previous and next match", async () => {
    const f = (await desk()).find((x) => x.ageGroupName === "U10" && x.result) as DeskFixture;
    const res = await get(`${T()}/m/${f.id}`);
    expect(res.text).toContain(`<title>U10 ${f.label}`);
    expect(res.text).toContain(">Finished</p>");
    expect(res.text).toContain("Next match →");
    await get(`${T()}/m/not-an-id`, 404);
  });

  it("find teams by name or club, without accents, and need two letters", async () => {
    const team = (await desk()).find((x) => x.ageGroupName === "U10")?.home as DeskFixture["home"];
    const word = (team.name.split(" ")[0] ?? "").toLowerCase();
    const res = await get(`${T()}/search?q=${encodeURIComponent(word)}`);
    expect(res.text).toContain(`href="${T()}/team/${team.id}"`);
    const short = await get(`${T()}/search?q=a`);
    expect(short.text).toContain("Type at least two letters");
    const none = await get(`${T()}/search?q=${encodeURIComponent("<zzz>")}`);
    expect(none.text).toContain("Nothing found for “&lt;zzz&gt;”.");
  });
});

describe("team pages (J2, J3)", () => {
  it("show the next match first, the pool, and where the team could go", async () => {
    const fixture = (await desk()).find(
      (f) => f.ageGroupName === "U10" && f.poolName === "B" && !f.result,
    ) as DeskFixture;
    const res = await get(`${T()}/team/${fixture.home.id}`);
    const text = res.text;
    expect(text).toContain(`<h1>${fixture.home.name}</h1>`);
    const next = text.indexOf("Next match");
    expect(next).toBeGreaterThan(0);
    expect(text.indexOf("Pool matches")).toBeGreaterThan(next);
    expect(text).toContain(`<strong>${fixture.label}</strong><br>v ${fixture.away.name}`);
    expect(text).toContain("Time and pitch to be confirmed");
    // N1: one small request, no JavaScript.
    expect(Buffer.byteLength(text)).toBeLessThan(20_000);
    expect(text).toContain("Where they could go");
    expect(text).toMatch(
      /Finish 1st in Pool B: <a href="[^"]+\/cup">Cup QF3<\/a> v <span class="ph">2nd in Pool A<\/span>/,
    );
    expect(text).toMatch(/Finish 4th in Pool B: <a href="[^"]+\/plate">Plate QF1<\/a>/);
    expect(text).toContain(
      `<meta property="og:description" content="Next: ${fixture.label} v ${fixture.away.name}.">`,
    );
  });

  it("show the team's knockout matches once it is in the bracket", async () => {
    for (const f of await desk()) {
      if (f.ageGroupName === "U10" && f.stage === "POOL" && !f.result) await save(f, 1, 0);
    }
    const qf1 = (await desk()).find(
      (f) => f.label === "Cup QF1" && f.ageGroupName === "U10",
    ) as DeskFixture;
    expect(qf1.home.id).not.toBeNull();
    const res = await get(`${T()}/team/${qf1.home.id}`);
    expect(res.text).toContain("<h2>Cup and Plate</h2>");
    expect(res.text).toContain(`<strong>Cup QF1</strong><br>v ${qf1.away.name}`);
    expect(res.text).not.toContain("Where they could go");
  }, 60_000);

  it("escape names typed by the organiser", async () => {
    const created = tournamentDetailSchema.parse(
      (
        await organiser
          .post(`/api/tournaments/${tournament.id}/age-groups`)
          .set(SAME_ORIGIN)
          .send({ name: "U13" })
          .expect(201)
      ).body,
    );
    const u13 = created.ageGroups.find((a) => a.name === "U13")?.id;
    const res = await organiser
      .post(`/api/tournaments/${tournament.id}/age-groups/${u13}/teams`)
      .set(SAME_ORIGIN)
      .send({ name: '<script>alert("x")</script> FC', clubName: "Escapers" })
      .expect(201);
    const team = res.body.ageGroup.teams.find((t: { name: string }) => t.name.includes("script"));
    const page = await get(`${T()}/team/${team.id}`);
    expect(page.text).not.toContain("<script>");
    expect(page.text).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; FC");
  });

  it("are 404 for an unknown or malformed id, or a team from another tournament", async () => {
    await get(`/t/${randomUUID()}`, 404);
    await get("/t/not-an-id", 404);
    await get(`${T()}/team/${randomUUID()}`, 404);
    await get(`${T()}/a/${randomUUID()}`, 404);
    // A team in another tournament, made here so the test needs no other data.
    const otherTournament = tournamentDetailSchema.parse(
      (
        await organiser
          .post("/api/tournaments")
          .set(SAME_ORIGIN)
          .send({ name: "Other Cup", startDate: "2027-02-01", endDate: "2027-02-02" })
          .expect(201)
      ).body,
    );
    const withAgeGroup = tournamentDetailSchema.parse(
      (
        await organiser
          .post(`/api/tournaments/${otherTournament.id}/age-groups`)
          .set(SAME_ORIGIN)
          .send({ name: "U9" })
          .expect(201)
      ).body,
    );
    const added = await organiser
      .post(
        `/api/tournaments/${otherTournament.id}/age-groups/${withAgeGroup.ageGroups[0]?.id}/teams`,
      )
      .set(SAME_ORIGIN)
      .send({ name: "Elsewhere U9", clubName: "Elsewhere AFC" })
      .expect(201);
    const other = added.body.ageGroup.teams[0] as { id: string };
    await get(`/t/${otherTournament.id}/team/${other.id}`); // it exists there
    await get(`${T()}/team/${other.id}`, 404);
    const res = await get(`${T()}/team/${randomUUID()}`, 404);
    expect(res.headers["cache-control"]).toBe("no-store");
  });
});
