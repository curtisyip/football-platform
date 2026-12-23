import type { NestExpressApplication } from "@nestjs/platform-express";
import { tournamentDetailSchema, type TournamentDetail } from "@football/schemas";
import request from "supertest";
import type { Agent } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaService } from "../src/database/prisma.service.js";
import { SAME_ORIGIN, deleteTestUsers } from "./support/app.js";
import { startSeeded } from "./support/seeded.js";

// The public home page's hero, About, key dates and contact (decision 0017).

let app: NestExpressApplication;
let organiser: Agent;
let tournament: TournamentDetail;
const userIds: string[] = [];

const url = () => `/api/tournaments/${tournament.id}/public-info`;
const home = () => request(app.getHttpServer()).get(`/t/${tournament.id}`).expect(200);
const INFO = {
  theme: "navy",
  heroImageUrl: "https://media.example.nz/hero.jpg",
  heroVideoUrl: "https://media.example.nz/hero.mp4",
  about: "Two days of football.\n\nEvery team plays three pool matches.",
  keyDates: "Sat 16 Jan: Pool matches\nSun 17 Jan: Finals",
  contactName: "Sam <Organiser>",
  contactEmail: "cup@example.nz",
  showScorers: true,
};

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

describe("public site details (decision 0017)", () => {
  it("start empty, and the home page shows the drawn banner and no contact", async () => {
    expect(tournament.publicInfo).toEqual({
      theme: "forest",
      heroImageUrl: null,
      heroVideoUrl: null,
      about: null,
      keyDates: null,
      contactName: null,
      contactEmail: null,
      showScorers: false,
    });
    const page = await home();
    expect(page.text).toContain('<section class="hero" aria-label=');
    expect(page.text).not.toContain("<video");
    expect(page.text).not.toContain("Questions about the tournament?");
    expect(page.text).toContain('<section class="counters" aria-label="In figures">');
    // The default colours (J11; decision 0019).
    expect(page.text).toContain("--deep:#0b3d24");
  });

  it("are saved, audited, and shown on the home page", async () => {
    const res = await organiser.put(url()).set(SAME_ORIGIN).send(INFO).expect(200);
    expect(tournamentDetailSchema.parse(res.body).publicInfo).toEqual(INFO);

    const audit = await app.get(PrismaService).auditEntry.findFirst({
      where: { tournamentId: tournament.id, action: "tournament.public-info" },
    });
    expect(audit?.after).toEqual(INFO);

    const page = (await home()).text;
    expect(page).toContain(
      '<img class="hero-media" src="https://media.example.nz/hero.jpg" alt="" fetchpriority="high"',
    );
    // The video loads only on wide screens for people who have not turned off motion.
    expect(page).toContain(
      '<source src="https://media.example.nz/hero.mp4" media="(min-width: 64rem) and (prefers-reduced-motion: no-preference)">',
    );
    expect(page).toContain(
      "<p>Two days of football.</p><p>Every team plays three pool matches.</p>",
    );
    expect(page).toContain("<li><strong>Sat 16 Jan</strong><span>Pool matches</span></li>");
    expect(page).toContain("Contact Sam &lt;Organiser&gt;");
    expect(page).toContain('<a class="btn primary" href="mailto:cup@example.nz">');
    expect(page).toContain(`<h1>${tournament.name}</h1>`);
    // The chosen colours (J11; decision 0019).
    expect(page).toContain("--deep:#1c2639");
  });

  it("refuse a link that is not https, and need the organiser", async () => {
    await organiser
      .put(url())
      .set(SAME_ORIGIN)
      .send({ ...INFO, heroImageUrl: "javascript:alert(1)" })
      .expect(400);
    await request(app.getHttpServer()).put(url()).set(SAME_ORIGIN).send(INFO).expect(401);
  });

  it("are cleared by sending blanks", async () => {
    const blank = Object.fromEntries(
      Object.keys(INFO)
        .filter((k) => k !== "theme" && k !== "showScorers")
        .map((k) => [k, ""]),
    );
    const res = await organiser.put(url()).set(SAME_ORIGIN).send(blank).expect(200);
    const { theme, showScorers, ...rest } = tournamentDetailSchema.parse(res.body).publicInfo;
    expect(theme).toBe("forest");
    expect(showScorers).toBe(false);
    expect(Object.values(rest)).toEqual(Array(6).fill(null));
  });

  it("refuse colours that are not a preset theme (J11)", async () => {
    await organiser
      .put(url())
      .set(SAME_ORIGIN)
      .send({ ...INFO, theme: "#ff0000" })
      .expect(400);
  });
});
