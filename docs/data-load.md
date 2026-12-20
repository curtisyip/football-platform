# Data load: input format

The one-off data load (C7; decision 0010) builds a new tournament from a folder of CSV files, then reports how the organiser's matches line up with the generated fixtures and how our standings compare with the organiser's (the correctness gate, requirements section 7).

Save each sheet as CSV (UTF-8) from a spreadsheet. Column names are not case-sensitive, and spaces count as underscores ("Home goals" is `home_goals`). Names are matched without case or extra spaces. Extra columns are ignored, so `date`, `time`, `pitch` and similar can stay: times and pitches are not loaded until scheduling exists (Phase 9).

## teams.csv (required)

One row per team. The rows of an age group decide its format (decision 0011):

- **One group, then a final:** every team in Pool `A`, 3 to 16 teams. Everyone plays everyone once, then 1st plays 2nd in the final.
- **One group, then placing matches:** the same teams.csv, with more than one knockout row (or any `Placing` row) in matches.csv. After the group, 1st plays 2nd (the final), 3rd plays 4th, and so on; with an odd number of teams the last team keeps its group place.
- **Four pools of 4, then the Cup and Plate:** exactly 16 teams, 4 in each of Pools A to D.

| Column | Required | Example |
|---|---|---|
| `age_group` | yes | `U11` |
| `pool` | yes | `A` or `Pool A` |
| `club` | yes | `Harbourside AFC` |
| `team` | yes | `Harbourside U11 White` |
| `seed` | no | `3` |
| `contact_name`, `contact_email`, `contact_phone` | no | an adult contact (no player data, C5) |

## matches.csv (optional)

One row per match, from the organiser's schedule and results.

| Column | Required | Notes |
|---|---|---|
| `age_group` | yes | |
| `stage` | yes | `Pool` (or `Pool A`), `Cup`, `Plate`, `Final` for the final after one group, or `Placing` for another placing match after one group |
| `home`, `away` | yes | team names as in teams.csv |
| `home_goals`, `away_goals` | for a result | leave both empty for a match not played yet |
| `decided_by` | no | knockouts: `normal`, `extra time` or `penalties`; pool matches: `penalties` only |
| `home_penalties`, `away_penalties` | no | the shoot-out score, in a knockout or a level pool match; implies `penalties` |
| `forfeit` | no | `home` or `away`: the side that forfeited, instead of goals |
| `label` | no | the organiser's own name for the match, shown in the report |

**How rows are matched:**

- **Pool matches:** by age group, pool and team pair, in either order. A row with home and away the other way round is applied turned round, and the report lists it.
- **Cup, Plate, final and placing matches:** by bracket and team pair, once the earlier results have decided who plays. Rows are applied in passes, quarter-finals first, so the order in the file does not matter.

## reference.csv (optional): the correctness gate

The organiser's own results, to compare with ours.

| Column | Notes |
|---|---|
| `age_group` | |
| `table` | `Pool A` to `Pool D`, or `Final` for the final placings (1 to 16, or 1 to the group's size) |
| `position` | 1, 2, ... |
| `team` | |

**Ties:** where teams are still level after every tiebreaker and the reference gives their order, the tie is decided in that order (H2), and the report says so.

## rules.json (optional)

The tournament's points, tiebreakers, shoot-outs in pool matches, forfeit score and seeding map, in the shape the organiser app saves (`tournamentRulesSchema`). Without it, the documented defaults apply (decisions 0006, 0008 and 0011), and shoot-outs in pool matches are turned on if any pool row has a shoot-out score. A rules.json without `shootOuts` plays draws in pools.

## Running it

Run locally against Docker Postgres first, then against the hosted database.

```bash
pnpm build
pnpm --filter @football/api data:load --dir <folder> --organiser <email> \
  --name "Elite Cup 2026 (shadow)" --start 2026-04-11 --end 2026-04-13 --report <folder>/report.md
```

For the hosted database, prefix the command with Neon's direct string:

```bash
DATABASE_URL="$(grep '^DATABASE_URL_UNPOOLED=' .env.local | cut -d= -f2- | tr -d '"')"
```

**What happens:**

- Every row is checked first. If any row has a problem, nothing is written; the script lists each problem with its file and line, and exits 1.
- Otherwise it creates a new tournament for the organiser, loads teams and pools, locks each draw (generating the fixtures) and applies the results. Every change is audited as the organiser.
- It then prints the report and exits 0 if everything matched, or 2 if there are mismatches or differences.
- Each run adds a new tournament and never changes an earlier one.

## Example: the 2026 Elite Cup

`apps/api/test/fixtures/elite-2026/` holds the real 2026 event in this format: three age groups, each one group then a final. It was built from the event's published results (team and club names and scores only). Walkovers are written as forfeits. Level group matches went to a shoot-out, and Cup Manager records the winner with one extra goal; Cup Manager does not publish the shoot-out score, so those rows keep the recorded score and say so in their label. `test/elite-2026.db.test.ts` replays it: every published table and final placing matches. The one row not applied is the Elite Group A & B final, shown as 0-0 with no winner: the shoot-out was most likely never entered, and a final must have a winner (decision 0011).
