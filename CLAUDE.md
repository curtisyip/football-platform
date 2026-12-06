# CLAUDE.md

Guidance for AI-assisted development on this repository. Read this first, then `docs/product/product-brief.md` and `docs/product/requirements.md`.

## Project

A web-based youth football tournament platform for New Zealand. Non-profit hobby project. The goal for the MVP is one real tournament completed successfully, proven first by a **shadow run** alongside Cup Manager for the Auckland International Youth Elite Cup (U9 to U12).

The long-term vision (player identity, clubs, leagues, discovery) is **not** in scope. Do not build toward it beyond the cheap protections listed below.

## MVP scope

Build: organiser accounts (email magic link) and a desk volunteer role, CSV team import, seeded draw with manual adjustment, automatic pool fixtures, Cup/Plate brackets with resolving placeholders, manual match placement with conflict warnings, central score desk (offline-tolerant), configurable standings, match status changes with bulk tool and notices, mobile-first public site with team pages, exports, audit log.

Do **not** build: players or rosters, statistics, club accounts, online registration, payments, push/SMS/email to parents, pitch-side score entry, auto-scheduler, leagues, discovery, a separate API. If a task seems to need one of these, stop and ask.

Cheap protections to keep: every team belongs to a club entity; every tournament belongs to an organiser; entries and matches carry statuses; all changes are audit-logged.

## Stack

- TypeScript everywhere, pnpm monorepo.
- Next.js app (server-rendered public pages, client-heavy organiser area). Confirm the version's cache invalidation behaviour before relying on it; a small spike for that requirement comes first.
- PostgreSQL, Prisma, Prisma Migrate. Docker Compose for local Postgres.
- Tailwind, shadcn/ui, React Hook Form, Zod, TanStack Query (organiser screens only).
- Auth: a library with email magic link (e.g. Auth.js or Better Auth). Decision pending.
- Testing: Vitest everywhere, Playwright for end-to-end.
- CI: GitHub Actions.
- Hosting: undecided; a simple platform host with managed Postgres and a CDN, region near New Zealand. Do not add AWS infrastructure, Terraform, SQS, Redis or a worker without being asked.

## Repository layout (target)

```text
football-platform/
├── CLAUDE.md
├── README.md
├── docs/
│   ├── product/
│   │   ├── product-brief.md
│   │   └── requirements.md
│   └── decisions/          # short decision records
├── apps/
│   └── web/                # Next.js app, including src/server/services
├── packages/
│   └── engine/             # pure TypeScript domain rules, no I/O
├── pnpm-workspace.yaml
└── package.json
```

## Architecture rules

1. **Pure engine.** Standings, tiebreakers, fixture generation, bracket placeholder resolution, draw/pot logic, and schedule conflict detection live in `packages/engine` as pure functions. No database, framework, clock, or randomness without an injected seed.
2. **Thin entry points.** Server actions and route handlers authorise, call a service, return. No business logic in components, actions, or handlers.
3. **Services** in `apps/web/src/server/services` are framework-agnostic and are the only code that touches Prisma. They should be extractable into a separate API later.
4. **Keep distinct:** fixtures (pairings), scheduling (time and pitch), and results (scores and status).
5. **Rules are configuration.** Anything marked **[CONFIRM]** in the requirements (points, tiebreaker order, seeding map, forfeit score, cancelled-knockout outcome, standings visibility) is configurable data with a documented default, never a constant.
6. **Warn, don't block** for draw and schedule conflicts. The organiser can override; overrides are logged.
7. **Preview before commit** for draw changes, score corrections that affect brackets, bulk operations, and withdrawals. Bulk operations are reversible as one unit.
8. **Audit everything** that changes state: who, what, when, before and after.
9. **Public site resilience.** Public pages are pre-rendered and cached, refreshed on change, with a published snapshot as fallback if the app or database is down. Poll every 30 to 60 seconds, no websockets.
10. **Desk offline.** The score desk queues entries locally with idempotency keys and syncs on reconnect. Never lose an entered score.
11. **Privacy.** Collect only adults' contact details. No children's data in the MVP. Do not add player fields, even optional ones.
12. **Keep it boring.** Prefer simple, conventional solutions. Add dependencies and infrastructure only when a requirement demands them.

## Testing

- The engine is tested exhaustively, including tiebreaker edge cases, bracket placeholder resolution, and corrections that cascade.
- Build **golden-file tests** from the organiser's real draw and results once available: expected standings and bracket outcomes per age group. Until then, use invented data and mark the tests as provisional.
- Playwright covers the critical flows: import teams, draw, generate fixtures, place matches, enter scores, public team page, bulk shift with notice.
- Test the reliability scenarios from the requirements (offline desk, snapshot fallback) before any live use.

## Working agreements

- Work in small vertical slices that can be shadow-tested early. Suggested order: tournament and teams (import), draw, pool fixtures, standings engine against golden data, score desk, brackets and placeholders, manual scheduling, public site with snapshots, match changes and bulk tool, exports, reliability rehearsal.
- Reference requirement IDs (e.g. `G5`, `I8`) in commits and tests.
- When a rule is unconfirmed, implement it as configuration with the documented default, note it in `docs/decisions/`, and do not guess silently.
- When a requirement conflicts with this file, ask before proceeding.
- No code or schema work on out-of-scope features, even if it seems convenient.

## Commands

To be filled in once the repo is scaffolded (install, dev, test, lint, migrate, e2e).

## Open items

See section 8 of `docs/product/requirements.md` for questions that only the organiser can answer. Hosting provider, auth library, and Next.js caching behaviour are decided during the first spike.
