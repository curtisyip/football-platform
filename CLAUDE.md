# CLAUDE.md

Guidance for AI-assisted development on this repository. Read this first, then `docs/product/product-brief.md`, `docs/product/requirements.md`, `docs/product/domain-model.md`, and `docs/decisions/`.

## Project

A web-based youth football tournament and league platform for New Zealand. Non-profit hobby project, also a vehicle for learning a real-world NestJS and React stack. The MVP goal is one real tournament completed successfully, proven first by a **shadow run** alongside Cup Manager for the Auckland International Youth Elite Cup (U9 to U12).

The long-term vision (player identity, clubs, seasons, discovery) is **not** in scope. Leagues are in scope only as fixtures and tables over weeks (decision 0012). Team managers with player squads (name, birth date, shirt number, passport details) and referees with match appointments are in scope (decision 0018, the owner's choice). The public site follows the Cup Manager event sites' layouts, with colour themes, club logos by link, "follow my teams" in the browser, live auto-refresh, and goal scorers with statistics and awards (decision 0019, the owner's choice). Do not build toward the rest beyond the cheap protections listed below.

## MVP scope and milestones

**Milestone 1, shadow-ready:** email and password login, tournament and age group setup, manual team entry with clubs, manual pool placement (or load an existing draw by script), pool fixtures, standings with configurable tiebreakers, Cup/Plate brackets with resolving placeholders, central score desk with reliable saves, basic public site with team pages, audit log, and a one-off data load script. Goal: pass the correctness gate against the Elite Cup data.

**Milestone 2, live-ready:** seeded draw, manual scheduling with conflict warnings (slot picker), match status changes with notices and a small bulk tool (shift by N minutes, move pitch), CSV and print-friendly exports, tested database restore, reliability rehearsal.

Competitions (decision 0012): each age group is a sequence of **stages**. A stage holds round-robin groups of any size and/or single matches; each slot's source is a team, a position in an earlier group, or the winner or loser of an earlier match. The two formats of decision 0011 (**4 pools of 4, then Cup and Plate**; **one group, then a final**) are templates of this structure. Leagues use the same stages, played on match days over weeks. Copy real events' structures through the data load and verify them against published results; never guess a format. Target events: the Elite Cup (shadow run), Cambridge Cup, Auckland Champions Cup and the Academy Premier League.

Do **not** build, even if convenient: player fields beyond decision 0018, passport or other file uploads (logos are links), statistics beyond decision 0019, club accounts, online registration, magic-link login, payments, any email or push/SMS to parents, pitch-side score entry, offline desk mode, auto-scheduler, seasons, promotion and relegation, discovery, CSV import screen, club merge, drag-and-drop scheduling, audit log viewer, generated PDF, app-level backup/restore, polling beyond decision 0019's refresh check, outcome-rule engine for cancelled matches, revert-as-a-unit for bulk changes. See section 9 of the requirements. If a task seems to need one of these, stop and ask.

Cheap protections to keep: every team belongs to a club entity; every tournament belongs to an organiser; entries and matches carry statuses; all changes are audit-logged; saves are idempotent.

## Stack

- TypeScript everywhere, pnpm monorepo.
- **Backend:** NestJS, REST, modular monolith. Renders the public pages as HTML. Swagger docs optional.
- **Frontend (organiser app):** React with Vite, Tailwind, shadcn/ui, React Router, TanStack Query, React Hook Form, Zod.
- **Shared types:** `packages/schemas` holds Zod schemas and types used by both apps. No generated API client for now.
- **Database:** PostgreSQL, Prisma, Prisma Migrate. Docker Compose for local Postgres.
- **Auth:** email and password with hashed passwords, accounts created by hand, httpOnly same-site cookie sessions. Serve the organiser app and the API from the same origin (API under a path prefix, or a reverse proxy) so no CORS is needed and no tokens live in browser JavaScript. Add CSRF protection. No outbound email in the MVP.
- **Testing:** Vitest everywhere, Playwright for end-to-end.
- **CI:** GitHub Actions.
- **Hosting:** undecided. A simple host with managed Postgres and a CDN, region near New Zealand. Do not add AWS infrastructure, Terraform, SQS, Redis or a worker without being asked.

## Repository layout (target)

```text
football-platform/
├── CLAUDE.md
├── README.md
├── docs/
│   ├── product/
│   │   ├── product-brief.md
│   │   ├── requirements.md
│   │   └── domain-model.md
│   └── decisions/          # short decision records
├── apps/
│   ├── api/                # NestJS
│   └── web/                # React organiser app (Vite)
├── packages/
│   ├── engine/             # pure TypeScript domain rules, no I/O
│   └── schemas/            # shared Zod schemas and types
├── pnpm-workspace.yaml
└── package.json
```

## Architecture rules

1. **Pure, shared engine.** Standings, tiebreakers, fixture generation, bracket placeholder resolution, draw/pot logic, and schedule conflict detection live in `packages/engine` as pure functions. No database, framework, clock, or randomness without an injected seed. The web app uses it for instant warnings and previews; the API re-checks and is the authority.
2. **Thin controllers.** Controllers authorise, call a service, return. No business logic in controllers or React components.
3. **Services** hold business logic and are the only code that touches Prisma.
4. **Keep distinct:** fixtures (pairings), scheduling (time and pitch), and results (scores and status).
5. **Rules are configuration.** Anything marked **[CONFIRM]** in the requirements (points, tiebreaker order, seeding map, forfeit score, cancelled-knockout handling, standings visibility) is configurable data with a documented default, never a constant.
6. **Warn, don't block** for draw and schedule conflicts. The organiser can override; overrides are logged.
7. **Preview before commit** for draw changes, score corrections that affect brackets, bulk operations, and withdrawals. A bulk operation is reversed by applying the opposite operation.
8. **Audit everything** that changes state: who, what, when, before and after. The log is written in full; there is no viewer screen yet.
9. **Public site resilience.** The API renders public pages as HTML with short cache lifetimes. Link-preview metadata (Open Graph tags and an image) is included as best effort; a working WhatsApp preview card is not an MVP requirement (J2). If the app or database is down, the CDN serves the last cached copy of each page, with a correct "last updated" time. Confirm this on the chosen host in the hosting spike at the start of Phase 6; if it does not work, publish rendered snapshots to object storage on every change instead. No websockets. The only polling is decision 0019's refresh check: a tiny, CDN-cached "last changed" request every 30 seconds while a page is visible, as an enhancement; pages work without JavaScript.
10. **Desk saves.** Every score save carries an idempotency key, shows saved or failed, retries automatically on a short drop, and keeps a failed entry on screen for manual retry. Never lose an entered score silently. There is no offline queue; the fallback is a printed match sheet entered in a batch.
11. **Privacy.** Collect only adults' contact details, and for players only what decision 0018 lists: full name, birth date, shirt number, passport number and expiry. Only names and shirt numbers are public, plus goal scorers where the tournament's setting allows it (decision 0019, off by default); birth dates and passport details never leave the organiser app and are audited as "changed", never by value. Do not add other player fields, even optional ones, without asking.
12. **Keep it boring.** Prefer simple, conventional solutions. Add dependencies and infrastructure only when a requirement demands them.

## Testing

- The engine is tested exhaustively, including tiebreaker edge cases, bracket placeholder resolution, and corrections that cascade.
- Build **golden-file tests** from the organiser's real draw and results once available. Until then, use invented data and mark those tests as provisional.
- The dev seed script (4 age groups of 16 teams) includes deliberately messy rows: similar club names, a missing seed, same-club teams. Use it for development and tests only.
- Playwright covers the critical flows: add teams, place pools, generate fixtures, enter scores (including a failed save and retry), public team page, and in milestone 2 the schedule and a bulk shift with notice.
- Test the reliability scenarios (failed saves, CDN serve-stale or snapshot fallback, database restore) before any live use.

## Build plan

Do Phase 0 first. If a spike fails, record the decision and adjust before building on it. Phases 1 to 5 need no hosting; the first public deployment happens in Phase 6. Each phase ends with something runnable.

### Milestone 1: shadow-ready

| Phase | Build | Done when |
|---|---|---|
| 0. Foundations | Monorepo, CI, Docker Postgres, empty apps, shared schemas. Spike: public HTML render with CDN cache headers, and serve-stale on origin error verified locally through a caching proxy. Hosting research only (`docs/decisions/0002-hosting.md`); the hosting spike is deferred to Phase 6 | Local spike results recorded in `docs/decisions/` |
| 1. Tournament and teams | Email/password login, tournament and age group setup, manual team add/edit/withdraw, club entities with duplicate warning, manual pool placement, dev seed script, audit entries written for every state change from this phase on | Seed data loads and can be edited in the UI |
| 2. Pool fixtures | Draw lock, pool fixture generation | Correct fixture counts; lock changes are logged |
| 3. Standings engine | Configurable points and tiebreakers, golden-file tests | Standings match the reference on replayed results |
| 4. Score desk | Fast entry, corrections, save state with retry, idempotent saves | Results entered quickly; a failed save is never lost silently |
| 5. Brackets | Cup and Plate generation, placeholders, cascade on correction, change preview | Bracket outcomes match the reference for all age groups |
| 6. Public site | Server-rendered pages, team pages, "last updated", best-effort link-preview metadata, built locally first (organiser's choice, decision 0009). Then the hosting spike (choose host and CDN, deploy, confirm serve-stale with the app and with the database down; decision 0002), before any public deployment | Fast on throttled mobile; stays up when the API is down |
| 7. Data load and shadow run | One-off script (C7): loads teams and pools, locks the draw so fixtures are generated, matches the organiser's schedule and result rows to the generated fixtures and reports mismatches; correctness comparison | Correctness gate passes, or each difference is classified |

### Milestone 2: live-ready

| Phase | Build | Done when |
|---|---|---|
| 8. Seeded draw | Seeds, pots, reproducible draw, manual moves | Same random seed gives the same draw |
| 9. Scheduling | Slot picker, manual placement, conflict warnings, overrides | One age group's schedule can be built |
| 10. Match changes | Reschedule, postpone, cancel (manual forfeit/slot handling), notices, bulk shift and move-pitch with preview | A pitch-closure scenario takes a few taps |
| 11. Export and restore | CSV and print-friendly page; database restore tested | A restore into a clean database works |
| 12. Rehearsal | Reliability test, parent findability test, organiser sign-off | Exit criteria in the requirements pass |

If time runs short in milestone 2, cut notices' targeting and the bulk tool's second operation before cutting reliable saves or the serve-stale fallback.

## Working agreements

- Work in small vertical slices. Reference requirement IDs (e.g. `G5`, `I8`) in commits and tests.
- When a rule is unconfirmed, implement it as configuration with the documented default, note it in `docs/decisions/`, and do not guess silently.
- When a requirement conflicts with this file, ask before proceeding.
- No code or schema work on deferred features.

## Commands

Run from the repo root unless noted. Node version is in `.nvmrc` (run `nvm use`); pnpm version is in `package.json`.

First-time setup:

```bash
nvm use
pnpm install                              # also generates the Prisma client (apps/api postinstall)
cp apps/api/.env.example apps/api/.env
docker compose up -d                      # local Postgres 18 on port 5432
pnpm --filter @football/api db:migrate    # apply migrations
pnpm build                                # the accounts script runs from dist/
pnpm --filter @football/api user:create --email you@example.nz --name "You" --role organiser
pnpm --filter @football/api db:seed       # optional: dev data, signs in as dev@example.test
```

Daily:

| Task | Command |
|---|---|
| Run API (:3000) and web app (:5173) | `pnpm dev`, then open http://localhost:5173 (Vite forwards `/api`, and `/t/` and `/static/` for the public pages) |
| Test everything | `pnpm test` (needs Postgres running) |
| Test one package | `pnpm --filter @football/engine test` |
| Lint / format | `pnpm lint`, `pnpm format` (`pnpm format:check` in CI) |
| Typecheck | `pnpm build` once, then `pnpm typecheck` (apps import the packages' built `dist/`) |
| Build | `pnpm build` |
| New migration after a schema change | `pnpm --filter @football/api db:migrate --name <change>`, then `db:generate` (Prisma 7 no longer regenerates the client on migrate) |
| Migration status / apply in deployed envs | `pnpm --filter @football/api db:status`, `db:deploy` |
| Regenerate Prisma client | `pnpm --filter @football/api db:generate` |
| Load dev data (C6: 4 age groups of 16 invented teams, messy rows; U9 and U10 draws locked (pool, Cup and Plate fixtures) with invented pool results, U9 Pool D tied for a decision; U11 placed, U12 unplaced; adds a new tournament each run) | `pnpm build`, then `pnpm --filter @football/api db:seed` (organiser `dev@example.test`, desk volunteer `desk@example.test`, team manager `manager@example.test` with an invented U9 squad, referee `referee@example.test` with three U10 matches, all with password `dev password for local use only`; never run it against the hosted database) |
| Create an account / set a password (asks for it twice, no echo) | `pnpm build`, then `pnpm --filter @football/api user:create --email <e> --name <n> --role organiser` (or `desk`), or `user:set-password --email <e>` |
| Stop Postgres | `docker compose stop` |
| End-to-end tests (Playwright, desktop and 360 px) | `pnpm build`, then `pnpm e2e` (first time: `pnpm --filter @football/e2e exec playwright install chromium`; uses ports 3100 and 4173, so `pnpm dev` can stay running) |
| Load the organiser's data (C7; format in `docs/data-load.md`, decision 0010) | `pnpm build`, then `pnpm --filter @football/api data:load --dir <folder> --organiser <email> --name <name> --start <date> --end <date>` (adds a new tournament each run; exits 2 when the report shows mismatches) |
| Hosted site (Vercel and Neon; decision 0002) | https://football.boonweb.co.nz. Setup and operations: `docs/hosting/vercel-spike.md`. Never deploy during a tournament: a deploy empties the CDN cache |
| Check public-page serve-stale through a local caching proxy | `pnpm build`, then `pnpm check:cache` (stop `pnpm dev` first; about 90 s) |
| Rehearsal load (N4: 500 public viewers, a score every 10 s; local build only; `docs/rehearsal.md`) | `pnpm build`, seed, start the built API on 3100, then `node scripts/rehearsal-load.mjs` |
| Restore test (dump, restore into a new empty database, compare every table; decision 0016) | `pnpm check:restore` (local), or with `RESTORE_SOURCE_URL` set to the hosted unpooled URL; restoring on Neon itself: `docs/hosting/restore.md` |

CI (`.github/workflows/ci.yml`) runs install, format check, lint, build, typecheck, migrations, tests and the Playwright end-to-end tests on pushes to `main` and on pull requests. A failed run uploads the Playwright report.

## Open items

See section 8 of `docs/product/requirements.md` for questions only the organiser can answer. The organiser's tiebreakers, seeding map, and sample data (teams, pools, schedule, results) are needed by Phase 3. Review NZ Privacy Act 2020 obligations for adults' contact details before loading real data. Three-way tie handling is set by the organiser's answer (requirement H1).
