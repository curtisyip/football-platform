# 0006: Standings and tiebreakers (Phase 3)

Status: accepted, with provisional defaults. Date: 17 December 2026.

## Context

Phase 3 adds pool standings (H1 to H3). The organiser has not yet confirmed the points system, the tiebreaker order or how three-way ties are broken (requirements §8). Every one of these is therefore configuration with a documented default (CLAUDE.md, rule 5). Standings are derived, never stored (domain model principle 3). Results arrive in Phase 4, so Phase 3 builds the engine, the rule set and golden-file tests on invented data, marked provisional until the organiser's real data replaces them.

## Decisions

### 1. Rule set (B3)

The settings are per tournament, stored on the tournament, edited by the organiser and audited.

| Setting | Default | Allowed |
|---|---|---|
| Points for a win, draw, loss | 3, 1, 0 | Whole numbers 0 to 10, win > draw ≥ loss (3/2/1 is allowed) |
| Tiebreaker order (after points) | head-to-head points, head-to-head goal difference, head-to-head goals scored, goal difference, goals scored | Any order of the criteria below, each at most once, at least one |
| Reapply head-to-head among teams still tied | yes | yes or no |

Points always come first. The last resort is always a manual decision by the organiser (H2); it is not in the list because nothing can come after it.

Criteria the engine supports:

- Head-to-head: `h2h-points`, `h2h-goal-difference`, `h2h-goals-for`. These are computed only from matches among the teams being separated.
- Overall: `goal-difference`, `goals-for`, `wins`, `goals-against` (fewer is better).

Wins and fewest goals conceded are not in the default. They are offered because they are common elsewhere and cost nothing.

The forfeit score (also B3) arrives in Phase 4 with results, the phase that uses it.

### 2. How ties are broken (H1)

1. Teams are ordered by points. Each group of teams level on points is separated by the criteria in order.
2. A criterion splits a group into smaller groups (better first). A group of one is placed. A group still level goes on to the next criterion.
3. A head-to-head criterion uses only the matches among the teams in the group when the head-to-head criteria began. For a three-way tie on points, that means the matches among those three teams.
4. **Reapply (default on):** if a head-to-head criterion separates some teams but not all, the head-to-head criteria start again from the first one in the run, using only the matches among the teams still level. With reapply off, the teams still level go on to the next criterion with head-to-head values from the original group.
5. Overall criteria use all of a team's pool matches.
6. If teams are still level after the last criterion, they share a position (shown as "2=") and the tie needs a manual decision.

### 3. Manual decisions (H2)

- A manual decision is an ordered list of the tied teams. It applies only when its set of teams is exactly the set still level. If results change so that a different set is level, the old decision no longer applies and the organiser is asked again.
- Decisions are stored and audited with the results in Phase 4. The engine takes them as input.

### 4. What the engine returns

For each team: position, played, won, drawn, lost, goals for and against, goal difference, points, and what separated it (a criterion, "manual", or nothing yet). It also reports any unresolved ties and whether every fixture in the pool has a result (bracket placeholders resolve only then, domain model §7).

Only finished matches count. A match without a result is ignored.

## Revisit when

- The organiser confirms points, tiebreakers and three-way tie handling. Update the defaults, and replace the provisional golden files with ones built from the Elite Cup reference.
- The organiser uses a criterion not listed here (for example fair play or age-group-specific rules).

## Amendment, 20 December 2026

The default tiebreaker order is now overall before head-to-head (goal difference, goals scored, then head-to-head points, goal difference and goals), the order the 2026 Elite Cup used. It reproduces all three of that event's published tables (decision 0011). Head-to-head first stays available.
