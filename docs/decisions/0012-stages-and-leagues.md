# 0012: Competitions in stages, and leagues

Status: accepted. Date: 22 December 2026.

## Context

The organiser asked for the platform to handle three more competitions, all run on Cup Manager (22 December 2026: "let's make our app able to handle all these tournaments/leagues"):

- [Cambridge Cup](https://cambridgecup.nz/): a 3-day tournament, 10 grades, 115 teams, 372 games (2026).
- [Auckland Champions Cup](https://aucklandchampionscup.nz/): a 3-day tournament, 11 grades (2026).
- [Academy Premier League](https://academypremierleague.co.nz/): a **league**. North and South (2027: North and South-East) leagues play weekly over a school term, with inter-group rounds, then a Finals Day with an APL Cup, Plate and Bowl and crossover rounds. 6 grades, 62 teams, 259 games (2026).

Their published 2026 results (read 22 December 2026: structure, team counts and scores only, no player data) show one shape everywhere, with nearly every grade different:

| Example | Structure |
|---|---|
| Cambridge 8th Grade, 8 teams | 2 groups of 4 → top 2 of each into a Cup group of 4, bottom 2 into a Plate group of 4 → a Cup final and a Plate final |
| Cambridge 10th Grade, 22 teams | groups of 4, 4, 4, 5, 5 → Cup finals groups of 3 and Plate groups of 3 → placing matches |
| Cambridge 14th Grade Boys, 11 teams | groups of 6 and 5 → Playoff A and placing games |
| Auckland 12th Grade, 3 groups | groups → Cup groups D and E → Cup final, plus placing games |
| APL U10 2026, 16 teams | North and South leagues → APL Cup, Playoff B, inter-zonal ranking games |

Group sizes run from 3 to 6, a grade can mix sizes, and some groups play more than one round robin. Our two fixed formats (decision 0011) cover none of these grades. Adding one generator per pattern would never catch up.

## Decisions

The organiser chose both (22 December 2026): **general stages**, and **leagues** are in scope.

1. **A competition is a sequence of stages.** Each age group (Cup Manager's "category" or grade) has ordered stages, such as "Group play", "Playoff A", "Finals". A stage holds:
   - **groups**: any number of teams (2 or more) playing a round robin, once or more (`rounds`, default 1); and/or
   - **matches**: single games such as a final, a 3rd-place match or a crossover, each with a label.
2. **Every slot has a source.** A team's place in a group, and each side of a match, is one of:
   - a team (the first stage, or a fixed pairing);
   - the team finishing in position *n* of a group in an earlier stage;
   - the winner or loser of an earlier match.

   Sources resolve the way bracket placeholders do now (decision 0008): when the feeding group is complete, or the feeding match has a result. A correction that changes a resolved slot shows a preview and asks before clearing later results (E3, E4). Kinds of source not yet seen in real data (such as "best 3rd place across groups") are not built.
3. **Matches in a group can be drawn; single matches cannot** unless the stage says so. A single match goes to extra time or penalties as now. Shoot-outs in group play stay a tournament setting (decision 0011 §4).
4. **Final placings are data.** An age group lists its placings as sources ("1st: winner of the Cup final; 3rd: 3rd in the Cup group" and so on). The public site and the data load comparison use them.
5. **The two formats become templates.** "4 pools of 4, then Cup and Plate" and "one group, then a final" create the same stage structure they generate now. Existing age groups are migrated to stages with identical fixtures, results and labels, and every existing test (the 2026 golden files included) must pass unchanged in outcome.
6. **Building the structure.** The organiser builds stages in the organiser app: add a stage, add groups (size, rounds) and matches, and pick each source from lists. A preview shows the fixture count and games per team before the draw is locked. The data load (C7) reads a structure file, so a real event can be copied exactly. No drag-and-drop.
7. **Leagues** are competitions whose matches run over weeks: groups with one or more round robins, played on match days across a term, then later stages (a finals day). They use the same stages. What a league adds:
   - **match days**: each round of a group can be given a date, and the desk and the public site list matches by match day;
   - **inter-group rounds**: a stage of fixed pairings between teams of different groups, counted in its own table.

   Still out of scope: seasons that carry over between years, promotion and relegation, registration, player records and statistics (Golden Boot, MVP), payments.
8. **Standings rules stay per tournament** (decision 0006). APL's order (goal difference before head-to-head) and the SGM order (points, goal difference, goals scored, goals against, wins, head-to-head) differ: "goals against" and "most wins" are added as tiebreakers only when a real event's data is loaded that needs them.
9. **Copy what was played.** Each competition is verified by replaying one real grade through the data load and comparing every published table and placing, as with the 2026 Elite Cup (decision 0011). Formats are never guessed.

## Build order

Each phase ends with a merged PR and everything runnable.

1. Scope documents (this record, CLAUDE.md, requirements).
2. Engine: stages, sources, resolution, placings, the two templates; exhaustive tests.
3. Storage: stages, groups, slots and matches in Prisma; migrate existing age groups; the API reads and writes them. The draw lock, standings, desk and brackets work from stages.
4. Organiser app: stage builder with preview; age group page, desk and public site show stages.
5. Data load: a structure file; golden test from one real Cambridge Cup grade and one Auckland Champions Cup grade.
6. Leagues: match days and inter-group rounds; golden test from one APL grade.

## Consequences

- The largest change since the start. The Elite Cup shadow run must keep passing at every phase.
- "Pool", "Cup" and "Plate" stop being fixed ideas in the code; they become names of groups and stages.
- The product brief's "leagues" horizon starts here, but only as fixtures and tables over weeks.

## Notes from building step 3

- **Storage.** An age group stores its structure as JSON, set when the draw is locked. For a format's age group, the structure is made from the template at lock and dropped at unlock. Age groups locked before structures were stored are read back as their template, rebuilt from their bracket fixtures' sources. Every fixture has a code that the structure names.
- **The organiser's own structure** is set with `PUT …/age-groups/:id/structure` before lock, and `DELETE` goes back to the format. Both are audited. It is checked in plain words: every source must point to an earlier stage, and only the draw fills the first stage's groups. The first stage's groups become the pools the draw fills, held to their sizes. The structure is kept when the draw is unlocked.
- **Groups fed by earlier stages** (a Cup group made of the pool winners) get their pools when the draw is locked, and lose them at unlock. Their games are shown with sides such as "1st in Group A" until those groups end. Their results record the teams that played, as knockout results do, and their tables and tie decisions work like any pool's.
- **Display.** A match may name a `section` ("Cup", "Plate") within its stage. Everything after the first stage is shown in blocks: one per section, or per stage when no section is named. Each block's public address is a slug of its name (`/cup`, `/plate`, `/playoff-a`). A one-group age group's final is now at `/final`, and the old `/cup` address still serves it. A migration gave the stored Cup and Plate structures their sections.
- Groups are shown by their own name ("Group A", "Cup group") rather than "Pool" plus a code. The organiser app's draw and fixture screens still say "Pool". The stage builder (step 4) changes them.

## Notes from building step 4

- The age group page has a "How it's played" section. It shows each stage with its match count, every group (teams, games each, and where its places come from), every match, and the final placings.
- Before lock, "Customise stages" opens the builder, which uses plain forms and lists (no drag-and-drop):
  - It starts from what the age group plays now.
  - The organiser names stages, groups and matches. Codes are made by the app.
  - Each place is picked from a list of the positions and results available before it.
  - Problems are listed in plain words as the organiser goes, and saving is refused until there are none.
  - "Use the format" goes back to the format's structure.
- The draw, pools and fixtures screens show each group's own name, and the pools section holds each group of a custom structure to its size.

## Notes from building step 5

- **The data load reads `structures.json`.** It is optional, maps an age group's name to its structure (the shape the builder saves), and is set before teams go into groups.
  - With a structure, `pool` names a first-stage group.
  - `stage` names a group, a single match or a whole stage, by code, name or label.
  - `table` names any group, or `Final`.
  - Slots may not name a team: teams come from the draw.
- Rows are applied in passes, and a tie the reference decides counts as progress. So a group fed by earlier groups is matched once those groups end, and a rematch (the same two teams in Group A and again in the Cup group) is told apart by the row's group.
- **Golden tests from two real 2026 events**, 8th Grade Mixed in each, from their published results:
  - **Cambridge Cup:** two groups of 4; the top two of each make the Cup group, the rest the Plate group; each ends in a final between its top two.
  - **Auckland Champions Cup:** one group of 6, the Cup Final between 1st and 2nd, and placing games 3rd v 4th and 5th v 6th.
  - Every published table and Cup Final result matches. Both use the default tiebreaker order (goal difference before head-to-head). In Auckland, that order is what puts Hibiscus Coast above Kerikeri, who beat them.
- **Final placings:** neither event publishes an overall ranking beyond the Cup Final, so the structures give placings 1 and 2 only. The rest are not guessed.

## Notes from building step 6

- **Match days.** Each fixture may have a match day (a date, no time), set by the organiser for a round of a stage's groups or for a stage's matches (each section on its own). Each change is audited. A day outside the tournament's dates is saved with a warning, never refused.
  - The desk shows each match's day, lists matches in the order they are played, and filters by day.
  - The public fixtures page lists matches by day, then by age group. Matches show their day elsewhere too, and a team's next match is the next one by day.
  - The data load reads a `date` column.
  - A fixture with a match day counts as scheduled, so unlocking or swapping is refused until the day is cleared (decision 0005 §4).
- **Days belong to matches, not rounds.** In APL U10 2026, two Sundays had two rounds, so league weeks do not follow generated rounds. The organiser dates rounds in the app; the data load copies each match's own day.
- **Golden test: APL 2026 U10.** North and South leagues of 8, then the APL Cup (eight teams, crossing the leagues) and Playoff B's two inter-zonal ranking brackets: 69 games over seven Sundays. Both tables and the final match the published results.
- **Inter-group rounds are not built yet.** No finished season has them:
  - The 2026 grades' "Extra" games (U9, U11, U12) are one-off games between two teams of the same league, each in its own two-team table.
  - Only 2027 has inter-group rounds, and that season is not finished. The organiser asked to copy only what has been played (22 December 2026).
  - They will be built from a finished season's published results.

