// Rehearsal load (N4, N5, N6; Phase 12): many public viewers browsing while the desk saves
// a score every few seconds. Reports errors and response times, and how soon each saved
// score shows on the public team page. No dependencies.
//
// Against a local build only, unless the organiser agrees otherwise: it signs in, locks
// draws and enters invented scores into the newest tournament of the signed-in organiser.
//
// Usage (after `pnpm build` and `pnpm --filter @football/api db:seed`, with the built API
// running on BASE, e.g. PORT=3100 APP_ORIGIN=http://localhost:4173 node apps/api/dist/main.js):
//   node scripts/rehearsal-load.mjs
// Settings by environment: BASE (http://localhost:3100), ORIGIN (http://localhost:4173),
// EMAIL, PASSWORD (the dev organiser), VIEWERS (500), SECONDS (120), SAVE_EVERY (10).

import { randomUUID } from "node:crypto";
import { proposeDraw } from "../packages/engine/dist/index.js";

const BASE = process.env.BASE ?? "http://localhost:3100";
const ORIGIN = process.env.ORIGIN ?? "http://localhost:4173";
const EMAIL = process.env.EMAIL ?? "dev@example.test";
const PASSWORD = process.env.PASSWORD ?? "dev password for local use only";
const VIEWERS = Number(process.env.VIEWERS ?? 500);
const SECONDS = Number(process.env.SECONDS ?? 120);
const SAVE_EVERY = Number(process.env.SAVE_EVERY ?? 10);

let cookie = "";
const api = async (method, path, body) => {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "football-app",
      Origin: ORIGIN,
      Cookie: cookie,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text.slice(0, 200)}`);
  return { res, json: text ? JSON.parse(text) : null };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const percentile = (sorted, p) =>
  sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] : 0;

// ---- Setup: sign in, lock every age group of the newest tournament. ----
const signIn = await api("POST", "/api/auth/sign-in", { email: EMAIL, password: PASSWORD });
cookie = (signIn.res.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
const tournaments = (await api("GET", "/api/tournaments")).json;
const newest = [...tournaments].sort((a, b) => String(b.id).localeCompare(String(a.id)))[0];
if (!newest) throw new Error("No tournament: run the dev seed first.");
const T = newest.id;
const detail = (await api("GET", `/api/tournaments/${T}`)).json;
console.log(`Tournament: ${detail.name}`);
for (const a of detail.ageGroups) {
  const url = `/api/tournaments/${T}/age-groups/${a.id}`;
  const ag = (await api("GET", url)).json;
  if (ag.drawLockedAt) continue;
  const confirmed = ag.teams.filter((t) => t.status === "CONFIRMED");
  if (confirmed.some((t) => t.poolId === null)) {
    const proposal = proposeDraw(
      confirmed.map((t) => ({ id: t.id, name: t.name, seed: t.seed })),
      ag.pools.map((p) => ({ name: p.name, capacity: 4 })),
      1,
    );
    const poolId = new Map(ag.pools.map((p) => [p.name, p.id]));
    await api("POST", `${url}/draw/make`, {
      drawNumber: 1,
      placements: proposal.placements.map((p) => ({
        teamId: p.teamId,
        poolId: poolId.get(p.poolName),
      })),
    });
  }
  await api("POST", `${url}/draw/lock`, {});
}
const desk = (await api("GET", `/api/tournaments/${T}/desk`)).json;
const teams = new Map();
for (const f of desk.fixtures) for (const s of [f.home, f.away]) if (s.id) teams.set(s.id, s.name);
// Pool matches: a knockout would need a winner, which random scores do not always give.
const toSave = desk.fixtures.filter(
  (f) => f.stage === "POOL" && f.result === null && f.home.id && f.away.id,
);
const pages = [
  `/t/${T}`,
  `/t/${T}/fixtures`,
  ...desk.ageGroups.map((a) => `/t/${T}/a/${a.id}`),
  ...[...teams.keys()].map((id) => `/t/${T}/team/${id}`),
];
console.log(
  `${desk.fixtures.length} matches, ${teams.size} teams, ${pages.length} public pages, ` +
    `${toSave.length} matches to score. ${VIEWERS} viewers for ${SECONDS} s, a save every ${SAVE_EVERY} s.`,
);

// ---- Load. ----
const end = Date.now() + SECONDS * 1000;
const views = { times: [], errors: 0, failures: [] };
const saves = { times: [], errors: 0, failures: [], lags: [] };

async function viewer() {
  await sleep(Math.random() * 5000);
  while (Date.now() < end) {
    const path = pick(pages);
    const start = performance.now();
    try {
      const res = await fetch(`${BASE}${path}`);
      await res.text();
      if (res.ok) views.times.push(performance.now() - start);
      else {
        views.errors++;
        views.failures.push(`${res.status} ${path}`);
      }
    } catch (e) {
      views.errors++;
      views.failures.push(`${e.cause?.code ?? e.message} ${path}`);
    }
    await sleep(2000 + Math.random() * 6000); // reading the page
  }
}

async function deskVolunteer() {
  let i = 0;
  while (Date.now() < end && i < toSave.length) {
    const tick = Date.now();
    const f = toSave[i++];
    const teamPage = `${BASE}/t/${T}/team/${f.home.id}`;
    const before = await (await fetch(teamPage)).text();
    const start = performance.now();
    try {
      await api("PUT", `/api/tournaments/${T}/fixtures/${f.id}/result`, {
        saveKey: randomUUID(),
        expectedVersion: f.resultVersion,
        change: {
          kind: "score",
          homeGoals: Math.floor(Math.random() * 5),
          awayGoals: Math.floor(Math.random() * 5),
        },
      });
      const saved = performance.now();
      saves.times.push(saved - start);
      // N6: how soon the public team page shows the change.
      for (let n = 0; n < 120; n++) {
        const after = await (await fetch(teamPage)).text();
        if (strip(after) !== strip(before)) {
          saves.lags.push(performance.now() - saved);
          break;
        }
        await sleep(500);
      }
    } catch (e) {
      saves.errors++;
      saves.failures.push(e.message);
    }
    await sleep(Math.max(0, SAVE_EVERY * 1000 - (Date.now() - tick)));
  }
}
const strip = (html) => html.replace(/Last updated[^<]*/g, "").replace(/datetime="[^"]*"/g, "");

await Promise.all([...Array.from({ length: VIEWERS }, viewer), deskVolunteer()]);

// ---- Report. ----
const report = (name, s) => {
  const t = [...s.times].sort((a, b) => a - b);
  console.log(
    `${name}: ${t.length} ok, ${s.errors} failed; ms p50 ${percentile(t, 50).toFixed(0)}, ` +
      `p95 ${percentile(t, 95).toFixed(0)}, p99 ${percentile(t, 99).toFixed(0)}, max ${(t.at(-1) ?? 0).toFixed(0)}`,
  );
  const counts = new Map();
  for (const f of s.failures) counts.set(f, (counts.get(f) ?? 0) + 1);
  for (const [f, n] of [...counts].slice(0, 5)) console.log(`  ${n} × ${f}`);
};
report("Public pages", views);
report("Desk saves", saves);
const lags = [...saves.lags].sort((a, b) => a - b);
console.log(
  `Public team page shows the save: ${lags.length} of ${saves.times.length}; ` +
    `ms p50 ${percentile(lags, 50).toFixed(0)}, max ${(lags.at(-1) ?? 0).toFixed(0)}`,
);
const ok = views.errors === 0 && saves.errors === 0 && lags.length === saves.times.length;
console.log(ok ? "No errors." : "Errors: see above.");
process.exit(ok ? 0 : 1);
