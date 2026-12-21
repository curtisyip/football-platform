# Hosting on Vercel and Neon: setup and operations

Decision 0002, amendment of 20 December 2026. Free tiers: Vercel Hobby (app, functions and CDN) and Neon Free (Postgres). Address: `football.boonweb.co.nz`, a subdomain of a domain the organiser owns, whose DNS is already on Cloudflare. Nothing here is public until the organiser says so; every page is `noindex`.

## What you do (accounts and access)

1. **Neon: done (20 December 2026).** Project `football-platform` (`spring-cell-76170265`), AWS Sydney (`aws-ap-southeast-2`), Postgres 18, linked to this repo with `neon init --agent claude-code --no-config` (no `neon.ts`, no new dependencies):
   - `.neon` (git-ignored) holds the org, project and branch ids; the linked branch is `production`.
   - `.env.local` at the repo root (git-ignored) holds `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (direct). The app never reads this file, so local development and tests stay on Docker Postgres.
   - The Neon plugin for Claude Code (skills and the Neon MCP server, OAuth) is installed for the user, not in the repo.
2. **Vercel** (https://vercel.com): sign up with GitHub on the Hobby plan. Import the `football-platform` repository with:
   - **Root Directory:** `apps/api` (Vercel then reads `apps/api/vercel.json`);
   - **Environment variables** (Production):

     | Name | Value |
     |---|---|
     | `DATABASE_URL` | `DATABASE_URL` from `.env.local` (pooled) |
     | `APP_ORIGIN` | `https://football.boonweb.co.nz` |
     | `PUBLIC_BASE_URL` | `https://football.boonweb.co.nz` |
     | `NODE_ENV` | `production` |
3. **Domain:** in Vercel, Project → Settings → Domains, add `football.boonweb.co.nz`. In Cloudflare DNS for `boonweb.co.nz`, add the CNAME Vercel shows (usually to `cname.vercel-dns.com`) with the proxy **off** (grey cloud, "DNS only"): Vercel's CDN does the caching, and two CDNs in a row would hide what we are testing. Nothing else in `boonweb.co.nz` changes.
4. Optionally, give Claude a Vercel token limited to this project, so it can read deployments and logs.

## How it runs on Vercel (20 December 2026)

Vercel's NestJS preset compiled `src/main.ts` a second time with its own settings, and failed on types our strict build accepts. So the project uses Vercel's plain setup instead (`apps/api/vercel.json`, framework "Other"):

- `pnpm build` builds everything once. The organiser app's build is copied to `apps/api/web-dist`, which Vercel's CDN serves.
- `api/index.js` is one function that runs the API's compiled `dist/serverless.js`.
- Rewrites send `/api`, `/t`, `/static` and `/spike` to the function, and every other path to the app's `index.html`.
- `WEB_APP_DIR` is ignored there; it is only for a host that runs the API alone. A leftover `WEB_APP_DIR` variable in the Vercel project is harmless.
- Vercel skips a deploy when nothing changed in `apps/api` or its workspace dependencies. The organiser app is bundled into this deploy, so `apps/api` lists `@football/web` as a dev dependency; without it, a change to the organiser app alone was never deployed (found 21 December 2026).
- `DATABASE_URL` (pooled) is set for Production only, so preview builds of open PRs cannot write to the real database.

## What Claude does

1. Apply migrations to Neon with the direct string (`DATABASE_URL_UNPOOLED` from `.env.local`) via `pnpm --filter @football/api db:deploy`.
2. Create your organiser account (you type the password): `user:create`.
3. Deploy; check the organiser app, the API and a public page on `https://football.boonweb.co.nz`.
4. Run the tests in decision 0002 and record headers (`x-vercel-cache`), timings and results there.

## Tests, as they map onto Vercel

| # | 0002 test | How on Vercel |
|---|---|---|
| 1, 2 | Cache hit, then fresh within about 60 s | Fetch a team page; `x-vercel-cache: HIT`, then `STALE`/`REVALIDATED` after 30 s |
| 3 | Database down | Disable the Neon compute, without a deploy: `neon api /projects/<project>/endpoints/<endpoint> -X PATCH -F endpoint.disabled=true` (and `false` to undo). The CDN must serve the last good copy |
| 4 | App down | Not testable: a deploy empties the cache (decision 0002, spike results) |
| 5 | Never-cached page while down | A clear error, not a blank page |
| 6 | Phone on mobile data in NZ | Under 2 s |
| 7 | Restore | Neon branch restore to a point in time into a new branch |

Results are in decision 0002.

## To confirm in the spike (the docs do not settle these)

- That the function region `syd1` is allowed on Hobby (`regions` in `apps/api/vercel.json`).
- That the function sees the original path (`/api/...`, `/t/...`) after a rewrite.
- That `CDN-Cache-Control: max-age=30, stale-while-revalidate=30, stale-if-error=86400` is honoured for function responses without `s-maxage`.
- That the Hobby plan's terms (non-commercial use) fit a non-profit tournament.

## Limits worth knowing

- Hobby: one function region; logs kept for one hour (our audit log is the record).
- Neon Free: 1 GB per project; compute pauses after 5 minutes idle and wakes in under a second.
- A cold function start takes a second or two; the desk shows saving until it answers.
