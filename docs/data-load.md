# Data load: input format

The one-off data load (C7; decision 0010) builds a new tournament from a folder of CSV files, then reports how the organiser's matches line up with the generated fixtures and how our standings compare with the organiser's (the correctness gate, requirements section 7).

Save each sheet as CSV (UTF-8) from a spreadsheet. Column names are not case-sensitive, and spaces count as underscores ("Home goals" is `home_goals`). Names are matched without case or extra spaces. Extra columns are ignored, so `time`, `pitch` and similar can stay: times and pitches are not loaded until scheduling exists (Phase 9). A `date` column in matches.csv is loaded as each match's match day.

## teams.csv (required)

One row per team. The rows of an age group decide its format (decision 0011):

- **One group, then a final:** every team in Pool `A`, 3 to 16 teams. Everyone plays everyone once, then 1st plays 2nd in the final.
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
| `stage` | yes | `Pool` (or `Pool A`), `Cup`, `Plate`, or `Final` for the final after one group |
| `home`, `away` | yes | team names as in teams.csv |
| `home_goals`, `away_goals` | for a result | leave both empty for a match not played yet |
| `decided_by` | no | knockouts: `normal`, `extra time` or `penalties`; pool matches: `penalties` only |
| `home_penalties`, `away_penalties` | no | the shoot-out score, in a knockout or a level pool match; implies `penalties` |
| `forfeit` | no | `home` or `away`: the side that forfeited, instead of goals |
| `label` | no | the organiser's own name for the match, shown in the report |
| `date` | no | the match day, written `2026-02-15` (decision 0012 §7). A day outside the tournament's dates is loaded with a warning |

**How rows are matched:**

- **Pool matches:** by age group, pool and team pair, in either order. A row with home and away the other way round is applied turned round, and the report lists it.
- **Cup, Plate and final matches:** by bracket and team pair, once the earlier results have decided who plays. Rows are applied in passes, quarter-finals first, so the order in the file does not matter.

## reference.csv (optional): the correctness gate

The organiser's own results, to compare with ours.

| Column | Notes |
|---|---|
| `age_group` | |
| `table` | `Pool A` to `Pool D`, or `Final` for the final placings (1 to 16, or 1 to the group's size) |
| `position` | 1, 2, ... |
| `team` | |

**Ties:** where teams are still level after every tiebreaker and the reference gives their order, the tie is decided in that order (H2), and the report says so.

## structures.json (optional): an age group's own stages

For an event that plays neither format, give each such age group its structure (decision 0012), keyed by the age group's name, in the shape the organiser app's stage builder saves (`competitionStructureSchema`). The first stage's groups are filled by the draw (every slot `{"kind": "draw"}`). Later slots name a group position (`{"kind": "position", "group": "A", "position": 1}`) or a match result (`{"kind": "winner", "match": "CUP-F"}`), never a team. The structure is checked first, like every row.

For an age group with a structure:

- **teams.csv** `pool` names a first-stage group by code or name (`A`, `Group A`). Each group needs exactly its size in teams.
- **matches.csv** `stage` names the row's group (`Group A`, `Cup Group`), single match (`Cup Final`), section of matches (`Inter-zonal Ranking Games A`), or whole stage (`Placing games`), by code, name or label. Rows are matched by that and the team pair, in passes, as the earlier results decide who plays. So a rematch in a later group is told apart from the first meeting.
- **reference.csv** `table` names any group by code or name, or `Final` for the structure's placings.

```json
{
  "8th Grade Mixed": {
    "stages": [
      { "code": "GROUPS", "name": "Group play", "groups": [
          { "code": "A", "name": "Group A", "size": 6, "rounds": 1, "slots": [{ "kind": "draw" }, "…"] }
        ], "matches": [] },
      { "code": "FINAL", "name": "Cup Final", "groups": [], "matches": [
          { "code": "CUP-F", "label": "Cup Final", "drawAllowed": false,
            "home": { "kind": "position", "group": "A", "position": 1 },
            "away": { "kind": "position", "group": "A", "position": 2 } }
        ] }
    ],
    "placings": [
      { "position": 1, "source": { "kind": "winner", "match": "CUP-F" } },
      { "position": 2, "source": { "kind": "loser", "match": "CUP-F" } }
    ]
  }
}
```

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

## Examples: the 2026 Cambridge Cup and Auckland Champions Cup

`apps/api/test/fixtures/cambridge-cup-2026/` and `auckland-champions-cup-2026/` each hold the 8th Grade Mixed grade, with its structure, from the event's published results (team and club names and scores only). Club names come from each event's published club list.

- **Cambridge:** Group A and Group B, then a Cup Group and a Plate Group (both include rematches), each followed by a final.
- **Auckland:** one group of 6, the Cup Final, and two placing games.

The Auckland Cup Final is marked as decided on penalties, but only the score Cup Manager shows (5-4) is published, so the row keeps that score and its label says so. Neither event publishes final placings beyond the Cup Final, so the references check every table and 1st and 2nd. `test/structures-2026.db.test.ts` replays both: every row matches a fixture, and every reference position matches.

## Example: the 2026 Academy Premier League, a league

`apps/api/test/fixtures/apl-2026/` holds U10 from the 2026 Academy Premier League, with its structure and match days, from the published results (team and club names, scores and dates only):

- North and South leagues of 8, played on Sundays from 15 February to 22 March. Two of those Sundays had two rounds.
- A finals day on 29 March: the APL Cup (quarter-finals 1st v 4th and 2nd v 3rd across the leagues, semi-finals, final), and Playoff B's two inter-zonal ranking brackets.

`test/apl-2026.db.test.ts` replays it. Every row matches a fixture, both league tables and the APL Cup final match, and every match gets its published day.

