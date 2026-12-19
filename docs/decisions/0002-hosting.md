# 0002: Hosting and public-site caching

Status: **accepted for the shadow run** (20 December 2026): Vercel Hobby and Neon Free, results below. Earlier: deferred to the start of Phase 6, then (18 December 2026) to after the public pages were built locally, at the organiser's choice (decision 0009). Research only; no accounts created. Date: 13 December 2026.

Decision to defer: Phases 1 to 5 do not depend on hosting, so the hosting spike moves from Phase 0 to the start of Phase 6, before any public-site work. Phase 0 instead checks the cache headers and serve-stale behaviour locally through a caching proxy. Re-check the findings below when the spike starts: regions, prices and CDN behaviour change. This record is completed with spike results before it is accepted. The requirements this serves: J7, J8, N3, N12, N13, and the same-origin auth rule in CLAUDE.md.

## What we need

- App (NestJS) and managed Postgres in the same region, as close to New Zealand as possible (N13).
- Daily database backups with a restore we can test (N12).
- A CDN in front of the public pages that serves the last good copy when the app or database fails (J8), with a correct "last updated" time.
- One origin for the organiser app and the API (cookie sessions, no CORS).
- Low cost for a hobby project; no AWS, Terraform, Redis or workers.

## Findings

1. **Fly.io is out.** Fly is closing its Sydney region: Managed Postgres moves to Singapore from 15 January 2027, and other workloads from 1 February 2027 ([Fly changelog, 10 Dec 2026](https://fly.io/changelog/2027-region-consolidation.md)).
2. **Render, Railway and Koyeb have no Sydney region.** The nearest is Singapore ([Render](https://render.com/docs/regions), [Railway](https://docs.railway.com/deployments/regions), [Koyeb](https://www.koyeb.com/docs/databases)). Workable, but it adds latency to every desk save and doesn't meet N13 as written.
3. **DigitalOcean has Sydney for both.** App Platform lists SYD for dynamic apps ([availability](https://docs.digitalocean.com/products/app-platform/details/availability/)), and Managed PostgreSQL is available in SYD1 ([availability](https://docs.digitalocean.com/products/databases/postgresql/details/availability/index.html.md)). DigitalOcean documents putting an external CDN such as Cloudflare in front of an App Platform app ([guide](https://docs.digitalocean.com/products/app-platform/how-to/configure-external-cdn/)).
4. **Cloudflare details that change our headers:**
   - Cloudflare does not cache HTML by default; a Cache Rule is needed ([default behaviour](https://developers.cloudflare.com/cache/concepts/default-cache-behavior/)).
   - **`s-maxage` disables `stale-while-revalidate` and `stale-if-error`** ([Cache-Control](https://developers.cloudflare.com/cache/concepts/cache-control/)). This is standard HTTP behaviour (`s-maxage` implies `proxy-revalidate`), so the Spike A header has to change whichever CDN we use.
   - `stale-if-error` fires when the origin *returns* a 5xx: our 503 when the database is down.
   - It is **not documented** for an origin that cannot be reached (Cloudflare's own 52x errors, i.e. the app is down). Always Online covers that case, but enabling it makes Cloudflare ignore `stale-if-error` ([Always Online](https://developers.cloudflare.com/cache/how-to/always-online/)). This is the main thing the spike must test.
   - `Cloudflare-CDN-Cache-Control` / `CDN-Cache-Control` set the CDN's caching separately from the browser's, and can carry `stale-if-error` ([CDN-Cache-Control](https://developers.cloudflare.com/cache/concepts/cdn-cache-control/)).
5. **Bunny CDN is a documented alternative for the app-down case.** It has a pull-zone "Stale Cache: While Origin Offline" option ([announcement](https://bunny.net/blog/introducing-stale-cache-more-efficient-cache-handling/)), PoPs in Auckland and Sydney ([network](https://bunny.net/network/australia)), and Asia/Oceania traffic at about US$0.03/GB ([pricing](https://docs.bunny.net/cdn/pricing)). It also gives a `*.b-cdn.net` hostname, so a spike needs no domain.

Prices are approximate and must be checked before signing up. Sources disagree in places.

## Options

| Option | Region | Serve-stale | Rough cost / month |
|---|---|---|---|
| **A. DigitalOcean App Platform + DO Managed Postgres + Cloudflare (free)** | Sydney | DB down: documented. App down: unproven | ~US$5 app + ~US$15 DB, plus a domain |
| **B. Same as A, with Bunny CDN instead of Cloudflare** | Sydney | DB down and app down: documented option | ~US$20 plus cents of CDN traffic (US$1 minimum) |
| C. Render or Railway in Singapore + Cloudflare | Singapore | As A | Similar |
| D. Fly.io | Sydney closing Q1 2027 | — | Ruled out |

## Recommendation

**DigitalOcean App Platform and Managed PostgreSQL in Sydney**, with the CDN chosen by the spike:

1. Try **Cloudflare first** (free, most widely used, NZ PoPs).
2. If it does not serve stale when the app is down, use **Bunny**.
3. If neither works, fall back to snapshots in object storage (J8).

App Platform can also route several components on one domain (API and public pages at one path, the organiser app's static build at another), which would give us the same origin. **To confirm in the spike.**

## Spike plan (needs accounts: your decision)

Setup, on the smallest plans, torn down or kept afterwards as you prefer:

1. One App Platform app in SYD running the current API, plus a dev-size Postgres in SYD1.
2. Fix the public-page headers first:
   - `Cache-Control: public, max-age=0` for browsers.
   - `CDN-Cache-Control: max-age=30, stale-while-revalidate=30, stale-if-error=86400` for the CDN, with no `s-maxage`.
3. A CDN in front of the public paths only: a Cloudflare Cache Rule with Always Online off, or a Bunny pull zone with "While Origin Offline" on.

Tests, each recorded with the headers seen (`cf-cache-status` or Bunny's equivalent) and timings:

| # | Test | Pass when |
|---|---|---|
| 1 | Fetch `/spike/team` twice through the CDN | Second fetch is a cache hit |
| 2 | After 30 s, fetch again | Fresh page within about 60 s (N6) |
| 3 | Stop the database, wait past 30 s, fetch | Last good copy served, with its old "last updated" time |
| 4 | Stop the app, wait past 30 s, fetch | Last good copy served (this is the uncertain case) |
| 5 | Fetch a never-cached URL while the app is down | Clear error page, not a blank one |
| 6 | Fetch from NZ on a phone over mobile data | Under 2 s (N1) |
| 7 | Restore last night's database backup into a new cluster | Restore works (N12; the full test is in Phase 11) |

A WhatsApp preview-card check is out of scope: previews are best effort (decision 0001, amendment on link-preview cards).

## Open questions for you

- Which domain to use (Cloudflare needs one on its nameservers; Bunny and DigitalOcean give free subdomains for a spike).
- Who owns the accounts and billing.
- Whether to keep the spike environment as staging afterwards.

## Amendment, 20 December 2026: free tiers first

The organiser asked for free hosting. Revised plan for the spike, replacing option A for now:

- **Vercel Hobby** runs the API as one function, with its CDN in front. Vercel documents `stale-if-error` for function responses: the last good copy is served when the function errors or cannot be reached ([changelog](https://vercel.com/changelog/stale-if-error-cache-control-header-is-now-supported), [cache headers](https://vercel.com/docs/caching/cache-control-headers)). No Cloudflare caching is needed.
- **Neon Free** for Postgres, through its pooled connection string, since serverless opens many short-lived connections ([free plan](https://neon.com/docs/introduction/free-plan)).
- **Address:** `football.boonweb.co.nz`. The domain's DNS is already on Cloudflare; the subdomain is a DNS-only CNAME to Vercel.
- **One origin:** when `WEB_APP_DIR` is set, the API also serves the organiser app's build (`apps/api/src/web-app.ts`), so this works on any host that runs only the API.
- **Why not Render's free tier:** it sleeps after 15 minutes and takes about a minute to wake ([Render](https://render.com/docs/free)), too slow for the desk.
- **Live use (milestone 2):** revisit the plan and its terms before the real tournament. A paid always-on host (option A) stays the fallback.

Setup steps, test mapping and open points: `docs/hosting/vercel-spike.md`. The app and the sessions keep no state in memory (sessions and sign-in throttling are in Postgres), so many short-lived function instances are safe.

## Spike results, 20 December 2026

Setup: `https://football.boonweb.co.nz` (a DNS-only CNAME in Cloudflare to Vercel); Vercel Hobby, function in Sydney (`syd1`); Neon Free, AWS Sydney, Postgres 18. Test data: the invented Dev Cup (64 teams, no draws locked) under the organiser's account, with no extra accounts (the seed's desk account has a published password, so it is never created there). Times are from a Mac on a home connection in New Zealand.

| # | Test | Result |
|---|---|---|
| 1 | Team page twice | **Pass.** First `MISS` 0.21 s, then `HIT` 0.13 s |
| 2 | After 30 s | **Pass.** `STALE` served at once (0.12 s) while refreshing; the next fetch was a fresh `HIT` |
| 3 | Database down (Neon compute disabled) | **Pass.** The cached team page stayed up as `STALE` at 40 s, 70 s and 120 s (past the 60 s refresh window), with its original "last updated" time. Health showed `database: fail` |
| 5 | Never-cached page with the database down | **Pass.** Clear 503 page |
| — | Recovery | **Pass.** Fresh page as soon as the compute was enabled |
| 4 | App down | **Not testable as specified, and not needed.** On Vercel the function can only be "down" by deploying a broken version, and **every deploy empties the CDN cache** (checked: a redeploy of identical code turned a `HIT` into a `MISS`, 0.98 s with a cold start). A function that fails at runtime returns 5xx, which is case 3. |
| 6 | Phone on mobile data in NZ | **Pass** (organiser, 20 December 2026): signed in, and a team page loaded on their phone. From a home connection: 0.11 to 0.24 s cached or warm, about 1 s on a cold start |
| 7 | Restore | **Pass.** A Neon branch from a point in time 7 minutes earlier had the state of that moment (1 account, no tournaments); deleted afterwards |

Other checks on the live site: the organiser app, API, public pages and images all served; sign-in accepted from the site's own origin and refused (403) from another; deployment URLs (`*.vercel.app`) sit behind Vercel's login, so only the custom domain is public; every page is `noindex`.

### Rules that follow

- **No deploys during a tournament.** A deploy empties the cache that keeps the public pages up. If one goes wrong, use Vercel's instant rollback to the previous deployment.
- **The cache covers a database failure, not a bad deploy.** The snapshot fallback (J8) is not needed for the shadow run.
- **Migrations and accounts** run from the organiser's machine with Neon's direct string (`.env.local`, `DATABASE_URL_UNPOOLED`); the app uses the pooled one.
- **Before live use (milestone 2):** re-check the Hobby plan's non-commercial terms and Neon's free limits, and decide whether to stay free.
