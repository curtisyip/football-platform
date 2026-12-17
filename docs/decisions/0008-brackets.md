# 0008: Cup and Plate brackets (Phase 5)

Status: accepted, with a provisional seeding default. Date: 17 December 2026.

## Context

Phase 5 adds the knockout stage (E2 to E5, G3 knockout results). The brief fixes the shape: the top two of each pool go to an 8-team Cup and the bottom two to an 8-team Plate, each "with placement games" (product brief §4; domain model §6). The pool-to-bracket seeding map is unconfirmed (E5 [CONFIRM]), so it is configuration with a default. Sides of a bracket fixture are placeholder rules until their source is final, and resolved sides are derived, never stored (domain model §2, rule 6).

## Decisions

### 1. Shape: full placement in each bracket

Each bracket has 12 fixtures, so every team gets a final position (Cup 1st to 8th, Plate 9th to 16th):

| Round | Fixtures |
|---|---|
| 1 | QF1, QF2, QF3, QF4 |
| 2 | SF1 (W QF1 v W QF2), SF2 (W QF3 v W QF4); 5th–8th semis: PSF1 (L QF1 v L QF2), PSF2 (L QF3 v L QF4) |
| 3 | Final (W SF1 v W SF2), 3rd place (L SF1 v L SF2), 5th place (W PSF1 v W PSF2), 7th place (L PSF1 v L PSF2) |

With 24 pool fixtures that is 48 per age group and 192 for four age groups, which matches the rehearsal load in N4 (190 matches). Labels read "Cup QF1", "Cup SF2", "Cup 5th–8th semi 1", "Cup final", "Cup 3rd place", "Plate 5th place" and so on. In a bracket the home side is the first-listed one.

### 2. Seeding map (E5, B3)

- Stored per tournament as the quarter-final pairings of each bracket, written as pool positions ("A1" is 1st in Pool A).
- **Default [CONFIRM]:** Cup QF1 A1 v B2, QF2 C1 v D2, QF3 B1 v A2, QF4 D1 v C2. Plate the same with 3rd and 4th: A3 v B4, C3 v D4, B3 v A4, D3 v C4. Pool winners A and B can meet only in the final, and teams from the same pool start in opposite halves.
- A valid map uses each Cup position (1st and 2nd of every pool) or Plate position (3rd and 4th) exactly once.
- The map is copied into an age group's bracket fixtures when its draw is locked. Changing the map later applies to age groups locked afterwards; to apply it to a locked age group, unlock and lock again (allowed while no match has a result).

### 3. Resolving placeholders (E3)

- A pool position resolves when every fixture in the pool has a result and no unresolved tie covers that position (decision 0006). "2nd in Pool B" with teams level in 2nd and 3rd stays unknown until the organiser decides the tie (H2).
- "Winner of" and "Loser of" resolve when that fixture has a result and both its sides are known.
- Until then the side shows the rule in words ("Winner Cup QF1"), never a guessed team.

### 4. Knockout results (G3)

- A knockout result always names a winner (domain rule 9). The score is the score at the end of play, including any extra time. It records how the match was decided: in normal time, after extra time, or on penalties.
- A level score must be decided on penalties, with a penalty score that is not level. "After extra time" needs a score that is not level.
- A forfeit gives the win to the other team, with the forfeit score, as in the pool stage.
- A knockout result, or a kick-off, can be entered only when both sides are known. The result records which two teams it was entered for.
- The desk asks for the shoot-out score as soon as the two scores are level, and offers "decided in extra time" otherwise. The database refuses inconsistent penalty data as a last line of defence.

### 5. Corrections that reach the bracket (E3, E4, G4)

- A correction's preview shows the bracket slots that change, as well as the standings.
- If a changed slot belongs to a knockout match that already has a result or has kicked off, the preview lists that match. Confirming the correction **clears** those results (and any results that depended on them, down the bracket), because they were for teams no longer in the slot. Each clearing is audited with the correction that caused it. The organiser re-enters what was really played.
- The save names the matches the preview listed. If the server would clear any other match (something changed in between), the save is refused and the desk asks for a new preview. Only the organiser can confirm such a correction; a desk volunteer's attempt is refused (E4 asks the organiser to confirm).
- Tie decisions and rule changes do not have a preview step. If one would change a slot whose match has a result or has kicked off, it is refused with the list of matches to clear first. Nothing changes silently (E4).
- Defensive check: a knockout result whose recorded teams differ from the current sides is flagged ("result for other teams") wherever it is shown.

### 6. Final placings

The age group's final positions 1 to 16 are derived from the four placement-deciding fixtures of each bracket: Cup final (1st, 2nd), Cup 3rd place (3rd, 4th), Cup 5th place, Cup 7th place, then the Plate (9th to 16th).

### 7. Age groups locked before Phase 5

They have no bracket fixtures. Unlock and lock again to add them (allowed while no match has a result). There is no real data yet; dev data is re-seeded.

## Revisit when

- The organiser confirms the seeding map or the consolation path (requirements §8). Different shapes are new generators, not configuration.
- A cancelled knockout match needs handling (I5, milestone 2): the organiser sets the slot by hand.
