# Phase 12 rehearsal

The milestone 2 exit checks (requirements section 7, N1 to N13) and where each stands. Automated items are rerun before any live use; the rest need the organiser or real people.

## Done and repeatable

| Check | How | Result (23 December 2026) |
|---|---|---|
| N4 rehearsal load: 192 matches, 64 teams, 500 public viewers, a score every 10 s | `node scripts/rehearsal-load.mjs` against a local build (see below) | No errors. Public pages p50 7 ms, p99 28 ms, max 109 ms over 12,026 requests; saves p50 165 ms; each save shown on the team page within 114 ms |
| N5 a failed save is never lost | Playwright `score-desk.spec.ts` (failed save, retry, correction) | Passes in CI on every change |
| N6 public pages within 60 s | Load script: saved score seen on the origin within 0.2 s; the CDN keeps pages 30 s, then refreshes (decision 0009) | Within 60 s by design |
| N3 serve-stale with the app or database down | `pnpm check:cache` locally; on Vercel in the hosting spike (decision 0002) | Passed |
| N12 restore into a clean database | `pnpm check:restore`, local and hosted source (decision 0016) | Every table matched, schema current |
| Bulk shift with a notice, seen publicly | Playwright `schedule.spec.ts` | Passes in CI |

The first load run found the origin managing only about 16 uncached pages a second (p50 30 s at 500 viewers): every page reloaded the whole tournament with many queries in sequence. The public data is now kept in memory until the tournament's newest audit entry changes (or for a minute at most), and age groups load in parallel. See `apps/api/src/public-site/public-data.ts`.

### Running the load rehearsal

```bash
pnpm build
pnpm --filter @football/api db:seed            # a new tournament; the script uses the newest
(cd apps/api && PORT=3100 APP_ORIGIN=http://localhost:4173 node dist/main.js) &
node scripts/rehearsal-load.mjs                 # VIEWERS, SECONDS, SAVE_EVERY to change the load
```

It signs in as the dev organiser, locks every age group of the newest tournament and enters invented scores. Run it against a local build only. Running it against the hosted site adds load and cost to the Vercel and Neon accounts and writes invented results, so it needs the organiser's agreement and a scratch tournament.

## Needs the organiser or real people

| Check | What to do |
|---|---|
| Correctness gate (section 7.1, N7) | Done for the 2026 Elite Cup data in Phase 7; repeat with any newly received results |
| Speed (7.2) | Time three tasks against Cup Manager: build one age group's schedule, shift a pitch by 45 minutes (Schedule page → Shift or move matches), correct a wrong score |
| Findability (7.3) | Several parents find their team's next match on a phone over mobile data; target under 10 s for most |
| Reliability on the hosted site (7.4) | With the organiser: a dropped desk connection (enter on the printed match sheet from the print-friendly page, then in a batch) and an application outage (public pages stay up from the CDN) |
| Restore on Neon | Rehearse restore from history into a new branch (`docs/hosting/restore.md`), and confirm the console steps written there |
| N11 privacy | Review NZ Privacy Act 2020 obligations for adults' contact details before loading real data |
| Sign-off (7.5) | The organiser agrees after several days of matching output |
| Open questions | Requirements section 8: match length and rest gap (default 30 minutes each), pool-to-bracket seeding, cancelled-knockout outcome, standings visibility, three-way ties |
