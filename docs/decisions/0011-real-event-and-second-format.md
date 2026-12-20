# 0011: The real 2026 event, and a second format

Status: accepted. Date: 20 December 2026.

## Context

Phase 7 needs the organiser's real data. The 2026 event's results are public on Cup Manager: [CARTERS Auckland International Youth Football Elite Invitational Cup 2026](https://aklinterelitecup.cupmanager.net/2026/result/categories), 19 to 21 January 2026, at Drury United. Read from the published results (team and club names, scores, times and pitches; no player data), they show an event shaped differently from the one the product brief assumed ("U9 to U12, 16 teams in 4 pools of 4", marked unverified).

| Category | Teams | Format | Games |
|---|---|---|---|
| Elite Group A & B | 9 | one group, single round robin, then a final | 36 + 1 |
| Elite Group C (born 2015 or later) | 10 | the same | 45 + 1 |
| Elite Group D (born 2016 or later) | 10 | the same | 45 + 1 |

## What the real event settles

1. **Tiebreakers (H1):** points, then goal difference, goals scored, head-to-head points, head-to-head goal difference and head-to-head goals. Overall comes before head-to-head. This order reproduces all three published tables exactly: position, record, goals and points for every team (golden files `elite-2026-*.json`). Our first provisional default, head-to-head first, would have moved 6 of the 29 teams, including Group C's 2nd and 3rd, the second of whom plays in the final. **This is now the default.** Head-to-head first stays available as `HEAD_TO_HEAD_FIRST`, and existing tournaments keep their stored order.
2. **Points:** 3 for a win, 0 for a loss, as our default.
3. **Forfeit (B3):** a walkover is 3-0, as our default. Group C has 9 walkovers, all by one team.
4. **No draws in group play.** A level group match goes to a shoot-out. The winner gets 3 points and the loser 0, and Cup Manager records the shoot-out winner one extra goal: 0-0 and a shoot-out shows as 1-0. 8 of the 126 group matches were decided this way. **This is a rule difference.** Our pool matches allow draws (1 point each) and have no penalties. Replaying Cup Manager's recorded scores gives identical tables, so the golden tests are unaffected. Supporting shoot-outs in group play is a separate change, needing the organiser's confirmation of the scoring.
5. **The final is 1st against 2nd** in the group.
6. **A final can end level with no winner.** Elite Group A & B's final was 0-0, with no shoot-out and no winner recorded. Our knockouts require a winner. **This is a rule difference**, to confirm with the organiser (a shared title?).

## Decisions

1. **Golden tests from the real event** (option 1). The three groups are golden files, compared with Cup Manager's published tables, which name no tiebreaker. They are not provisional. The invented U11 files remain, pinned to head-to-head first, to test that logic.
2. **Two formats** (option 2; the organiser chose both). An age group's format is chosen when it is created:
   - `POOLS_4X4_CUP8_PLATE8`: 16 teams, 4 pools of 4, then the Cup and Plate (unchanged);
   - **one group of any size from 3 to 16, single round robin, then a final between 1st and 2nd**. It is built next, through the engine, the draw lock, the desk, standings, the public site and the data load.

   This replaces CLAUDE.md's "exactly 16 teams in 4 pools of 4" with these two formats.
3. **Two tournaments:** the 2026 event is loaded as its own tournament in the new format, and the 4×4 format stays for tournaments that use it.
4. **The rule differences** (shoot-outs in group play, a final with no winner) are recorded here and not built until the organiser confirms how they should work.

## Results

- **Golden standings:** our engine reproduces all three published group tables (`packages/engine/src/golden/elite-2026-*.json`).
- **The whole event, replayed through the data load** (`apps/api/test/fixtures/elite-2026`, `test/elite-2026.db.test.ts`):
  - all 29 teams load and each age group's draw locks in the new format;
  - each age group gets its group matches and its final (36 + 1, 45 + 1, 45 + 1);
  - every row matches a generated fixture;
  - every published table and final placing matches.
  - The one row not applied is the Elite Group A & B final: 0-0, with no winner (point 6 above).
- **Pool positions:** a draw position may now run from 1 to 16 (it was 1 to 4).
- **Format choice:**
  - The organiser app asks for the format when an age group is added, and the format is fixed after.
  - The data load treats an age group with every team in Pool A as one group, then a final.
- **Naming:** the group is shown as "Pool A", and the final as "Final".

## Revisit when

- The organiser confirms the shoot-out scoring in group play, and whether a final may end without a winner.
- The data load has replayed the whole 2026 event in the new format (Phase 7 correctness gate).
