# 0010: Data load script (Phase 7)

Status: accepted, provisional until the organiser's Elite Cup data arrives. Date: 20 December 2026.

## Context

Phase 7 needs a one-off script (C1, C7) that loads the organiser's teams and pools, locks each draw so our generator creates the fixtures, matches the organiser's schedule and result rows to those fixtures, and reports mismatches. It also needs a correctness comparison against the organiser's reference (requirements section 7).

The organiser asked to start Phase 7 before their data was available.

## Decisions

1. **Our own documented CSV format** (`docs/data-load.md`): `teams.csv`, plus optional `matches.csv`, `reference.csv` and `rules.json`. When the real export arrives, it is converted to this format, or the reader is adapted. Only the reader changes; matching and reporting stay. No CSV import screen (deferred, section 9).
2. **Through the app's own services.** The script creates the tournament, age groups, teams and placements, locks the draw, saves results and decides ties through the same services as the organiser app. Every rule, the bracket cascade and the audit therefore apply exactly as in live use. Audit entries name the organiser, who runs the script.
3. **Check everything before writing.** Every row is validated first, with its file and line reported. Then the whole format is checked: 16 teams in 4 pools of 4, no repeated names, every team in a match row known. If any check fails, nothing is written.
4. **Matching rules:**
   - **Pool rows:** by age group, pool and team pair, in either order. Rows with home and away the other way round are applied turned round, and listed.
   - **Knockout rows:** by bracket and team pair, in passes, as earlier results decide who plays.
   - **Reported both ways:** rows matching no fixture, and fixtures with no row.
5. **Ties after every tiebreaker** are decided from the reference's order when it gives one, and reported. Without a reference order they are left for the organiser in the app.
6. **Correctness gate:** our pool positions and final placings 1 to 16 are compared with `reference.csv`. Each difference is listed, to be classified by hand as an engine bug or a rule difference.
7. **A new tournament per run.** Nothing earlier is changed or deleted, so a run can be repeated after fixing the input.
8. **Times and pitches are not loaded.** They are scheduling (Phase 9). Their columns can stay in the file and are ignored.
9. **Exit codes for scripting:** 0 when clean, 1 for input problems, 2 when the report shows mismatches or differences.

## Notes

- **Parallel queries:** two reads that ran in parallel inside a transaction (standings and the draw's fixture usage) now run one after another, because a transaction has one connection. Prisma 7's Postgres adapter still triggers pg 8's "already executing a query" deprecation warning from its own nested reads. This is harmless on pg 8, so pg stays on 8 until Prisma handles it.
- **Tests:** they use an invented age group (`apps/api/test/data-load.db.test.ts`) and are provisional. They are replaced with golden tests from the Elite Cup data when it arrives (CLAUDE.md, Testing).

## Revisit when

The organiser's export arrives: map its columns, then run the load locally and on the hosted database, and record the correctness gate result.
