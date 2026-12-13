# 0003: Public page rendering and caching (Phase 0 spike, local)

Status: accepted for Phase 0. Date: 13 December 2026. The real CDN is verified in the Phase 6 hosting spike (decision 0002).

## Question

Can the API render public pages that a cache in front of it keeps serving when the database or the app is down, with the original "last updated" time (J7, J8, N3)?

## What was built

- `GET /spike/team` in `apps/api`: a server-rendered demo team page outside `/api`. It has no JavaScript, about 2.4 KB of HTML, best-effort link-preview tags, and a last-updated time in NZ time.
- The page reads the database, so it fails like a real page will. On failure it returns a small HTML 503 with `no-store`.
- Cache headers:
  - Browsers: `Cache-Control: public, max-age=0`.
  - CDN: `CDN-Cache-Control: max-age=30, stale-while-revalidate=30, stale-if-error=86400`.
  - Errors: `no-store` on both.
  - `s-maxage` is not used, because it forbids serving stale copies.
- A local stand-in CDN: nginx 1.30 (`infra/local-cache/nginx.conf`, compose profile `cache`), configured by hand with the same policy, because nginx does not read `CDN-Cache-Control`.
- `pnpm check:cache` (`scripts/check-local-cache.sh`) runs the scenarios end to end.

## Results

All checks passed on 13 December 2026:

| Scenario | Result |
|---|---|
| First and second request | 200 MISS, then 200 HIT, same page |
| Database stopped; origin returns 503; cache expired | Visitor gets 200 STALE with the original last-updated time |
| App stopped (connection fails); cache expired | Visitor gets 200 STALE with the original last-updated time |
| App stopped; page never cached | Clear gateway error (504 on Docker Desktop, where the connection times out) |
| App and database back | Fresh page with a new last-updated time within a few seconds |

## Conclusions

- The app side of J8 works. Errors are never cached, the page carries its own last-updated time in the HTML, and a cache configured with this policy keeps serving the last good copy in both failure modes.
- Not proven: that a real CDN applies these headers the same way. Cloudflare documents `stale-if-error` only for origin 5xx responses, not for an unreachable origin (decision 0002). This is the first test of the Phase 6 hosting spike.
- A visitor asking for a page the cache has never seen gets a gateway error while the app is down. That is acceptable for the MVP: parents reuse the same few team links.

## Revisit when

The Phase 6 hosting spike chooses the CDN, or the cache lifetimes need tuning against N6 (public pages updated within 60 s of a save).
