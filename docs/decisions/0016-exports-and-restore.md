# 0016: Exports and a tested restore

Status: accepted. Date: 23 December 2026.

## Context

Phase 11: K1 (CSV exports and a print-friendly page per age group) and N12 (a database restore tested before the first live event). A generated PDF and app-level backup and restore are deferred (requirements section 9); K2 relies on the host's automated backups.

## Decision

1. **Three CSV downloads per age group**, from the API (`GET /api/tournaments/:t/age-groups/:a/export/schedule|results|standings`):
   - schedule: date, kick-off, venue, pitch, match, teams, status;
   - results: the same with goals, how it was decided (extra time, penalties with the shoot-out score, forfeit by whom) and status;
   - standings: every group's table with a note for withdrawn, tied and not final.
   They are built from the same views as the desk and the standings, so they always agree with the screens. They are available once the draw is locked, to the organiser (and a desk volunteer, who can see the desk anyway).
2. **Spreadsheet-safe CSV:**
   - RFC 4180 quoting and CRLF line ends;
   - a UTF-8 byte order mark, so Excel reads macrons;
   - a leading apostrophe on any text cell starting with `=`, `+`, `-`, `@`, tab or carriage return, so a team name never runs as a formula.
   Sent with `Cache-Control: no-store` and as an attachment.
3. **Print-friendly page** (`/tournaments/:t/age-groups/:a/print` in the organiser app, without the app's navigation):
   - the match sheet by day in play order: time, pitch, match, teams, and the score if entered, otherwise two empty boxes to write it in (the desk's paper fallback, G5);
   - then the standings on a new page.
   The browser prints it or saves it as PDF.
4. **Restore test:** `pnpm check:restore`.
   - It dumps the public schema of a source database: the local one, or the one at `RESTORE_SOURCE_URL`. The URL travels in the environment and is never printed.
   - It restores the dump into a brand-new local database and compares every table, row count and checksum of every row.
   - It checks that Prisma reports the restored schema up to date, then drops the scratch database and the dump.
   The source is only read.
5. **First result** (23 December 2026): both the local database (about 50,000 rows) and the hosted one restored completely into a clean database, every table matching. Restoring on the host itself (Neon's restore from history) is written up in `docs/hosting/restore.md` for the rehearsal (Phase 12). It changes the hosted project, so the organiser runs it or approves it.

## Consequences

- No new dependencies; the check uses the Postgres tools in the local Docker image.
- A dump contains adults' contact details and password hashes: keep any kept copy private, and delete it when no longer needed (N11).
