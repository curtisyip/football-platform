# 0013: The seeded draw

Status: accepted. Date: 22 December 2026.

## Context

Milestone 2 starts with the seeded draw (Phase 8; D1, D2). D2 describes it: pots by seed (seeds 1-4 pot 1, 5-8 pot 2, and so on), one team per pool per pot, random order within a pot, a random draw when there are no seeds, and the same random seed giving the same draw. How the organiser produces the draw and seeds today is still an open question (requirements §8), so this follows D2 as written and adds nothing it does not say. In particular, the draw does not try to keep teams from one club apart: that stays a warning (D3, rule 6).

## Decision

1. **Ranking (D1)** is the existing optional seed on each team, set on the team form. A lower number is a higher seed; gaps do not matter (10, 20, 30 rank like 1, 2, 3). Teams that share a seed are ordered at random among themselves, and the preview says so.
2. **Pots.** Teams are ranked: seeded teams by seed, then unseeded teams in random order. Each pot takes as many teams as there are pools with room, and draws them into those pools one each, in random order. With four pools of four, seeds 1-4 make pot 1 and 5-8 pot 2. With six seeds, pot 2 is seeds 5 and 6 and two unseeded teams. With no seeds the draw is random. Groups of different sizes (the organiser's own structure, decision 0012) fill until full, so smaller groups drop out of later pots.
3. **Positions.** A team's position in its pool is the pot it came from: the pot 1 team is position 1. Positions set the round-robin order, as for a manual draw.
4. **Draw number.** The randomness comes from a draw number from 1 to 999999, fed to a small seeded generator (Mulberry32) in the engine, so the engine stays pure (rule 1). The organiser app picks a fresh number with the browser's random source, or the organiser types one in to make the same draw again. The same teams, seeds, pools and number always give the same draw. Teams are put in a fixed order by id before the draw, so the order they arrive in does not matter, and so the browser and the server always agree.
5. **Preview before commit (rule 7).** The organiser app shows the proposed pools, each team's pot and seed, same-club warnings, teams sharing a seed and how many current placements it replaces. "Try another draw" picks a new number. "Use this draw" sends the number and the placements shown. The API makes the draw again from the number and refuses it with 409 if it differs, so what is saved is what was shown, even if a team or seed changed in between.
6. **Only before lock.** Making a draw replaces every placement in the age group; after lock it is refused (409), and teams move only by a swap (decision 0005). Withdrawn teams are not drawn. Manual moves (D3) still work after a draw.
7. **Audit (D5).** One `draw.make` entry per draw: before, each team's pool and position; after, the draw number and each team's pool, position and pot.

## Consequences

- `proposeDraw`, `seededRandom` and `isDrawNumber` in `packages/engine/src/draw.ts`, tested for reproducibility, pots, unseeded teams, shared seeds, uneven groups and refusals.
- `POST /api/tournaments/:t/age-groups/:a/draw/make` with `{ drawNumber, placements }`.
- The "Seeded draw" panel at the top of the Pools section, before lock.
- Still open with the organiser: whether pots should also keep clubs apart, and whether the Elite Cup seeds teams at all. Neither is guessed.
