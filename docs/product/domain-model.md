# Domain Model (v0.1)

A plain-language description of the concepts, how they relate, and the rules attached to them. No schema and no code: this is the document Phase 1's schema and the engine's types are designed from. Requirement IDs refer to `requirements.md`. **[CONFIRM]** marks rules that depend on the organiser.

## 1. Modelling principles

1. **Fixture, placement and result are separate.** A *fixture* is a pairing the structure demands and exists from the moment the draw is locked. A *placement* puts it at a time on a pitch and may not exist yet. A *result* exists only after play. Keeping them apart makes "unplaced", "postponed with no new time" and "not yet played" ordinary states, and stops scheduling, bracket and standings logic from tangling.
2. **Placeholders are rules, not blank slots.** Each side of a bracket fixture is either a fixed team or a rule such as "Winner of QF1" or "2nd in Pool B". The resolved team is derived by evaluating the rule against results. Correcting a score re-evaluates the rules, so the cascade comes for free.
3. **Standings are derived, never stored as truth.** They are computed from finished results and the rule set. A correction can never leave them stale. Caching is a performance detail only.
4. **Format is data, the generator is code.** An age group's structure (pools, which positions feed which bracket slot) is described as data. One generator builds the 16-team, 4-pool format; other formats become new generators, not model changes.
5. **Time is stored unambiguously.** Times are stored as exact instants, and each tournament has a time zone (New Zealand, with daylight saving) used for display and for "per day" rules.
6. **Everything that changes state leaves an audit entry.**

## 2. Concepts

M1 = Milestone 1 (shadow-ready), M2 = Milestone 2 (live-ready), M3 = after milestone 2, the owner's additions (decision 0018).

### Ownership and access

| Concept | What it is | Milestone |
|---|---|---|
| **User** | A person who signs in, with a role: organiser or desk volunteer. | M1 |
| **Organiser** | The owner of one or more tournaments. A tournament belongs to exactly one organiser. | M1 |
| **Tournament** | One event: name, dates, venue(s), time zone, pitches, and its rule set. Everything below hangs off a tournament. | M1 |
| **Desk access** | A volunteer's permission to enter and correct scores in one tournament. | M1 |

### Structure

| Concept | What it is | Milestone |
|---|---|---|
| **Age group** | A division within a tournament (e.g. U10) with a team cap and a format. Has its own pools, brackets, and standings visibility setting. | M1 |
| **Pool** | A round-robin group within an age group's pool stage. | M1 |
| **Stage** | A phase of an age group: the pool stage, the Cup bracket, the Plate bracket. | M1 |
| **Pitch** | A named playing area at a venue. | M1 |

### Teams

| Concept | What it is | Milestone |
|---|---|---|
| **Club** | A named entity that teams belong to. Created from the club name on entry; duplicate names produce a warning. Holds nothing else yet. | M1 |
| **Team entry** | A team entered into one age group, belonging to one club. Has a status (confirmed, withdrawn), an optional seed, and an adult contact (name, email, phone). | M1 |
| **Team manager** | An account that manages one or more team entries' squads (decision 0018). | M3 |
| **Player** | A child in a team's squad: full name, birth date, shirt number (unique in the team), passport number and expiry, and whether the organiser checked the passport. Only the name and shirt number are public. | M3 |
| **Pool placement** | Which pool a team entry sits in, and its position in the draw. Loaded by script or placed by hand in M1; produced by the seeded draw in M2. | M1 |
| **Draw lock** | The point after which pool membership is fixed and fixtures exist. Changes after lock require a previewed, confirmed action. | M1 |

### Matches

| Concept | What it is | Milestone |
|---|---|---|
| **Fixture** | A pairing in an age group and stage, with two sides and a label (e.g. "Pool A, round 2", "Cup QF2"). Exists from lock. | M1 |
| **Side** | One end of a fixture: either a fixed team entry or a **placeholder rule**. | M1 |
| **Placeholder rule** | One of: *pool position* ("2nd in Pool B"), *winner of fixture*, *loser of fixture*. Resolves to a team when its source is final. | M1 |
| **Placement** | Assigns a fixture to a pitch and a start time. A fixture has at most one placement. | M1 |
| **Result** | The outcome of a played fixture: scores, how it ended (normal, extra time, penalties, forfeit, walkover), and for knockouts the winner. A fixture has at most one current result. | M1 |
| **Match status** | Where a fixture is in its life: scheduled, in progress, finished, not played. In M2 also postponed and cancelled. | M1 |
| **Match change** | A record of a reschedule, postponement or cancellation, with old and new values and when it happened. | M2 |
| **Bulk operation** | A group of match changes made by one action (shift a range, move a pitch), with one combined notice. | M2 |
| **Referee appointment** | The referee (an account with access to the tournament) appointed to a fixture; at most one per fixture (decision 0018). | M3 |
| **Notice** | A message shown on the public site: tied to the whole tournament, a match, or a bulk operation. Has a timestamp and can be cleared. | M2 |

### Rules and trust

| Concept | What it is | Milestone |
|---|---|---|
| **Rule set** | Tournament-level settings: points for win/draw/loss, tiebreaker order, minimum rest gap, match duration, forfeit score, pool-to-bracket seeding map. Standings visibility is set per age group. All **[CONFIRM]**. | M1 |
| **Audit entry** | Who, what, when, and before/after values for any state change. | M1 |
| **Save request key** | A unique key sent with each score save so a retry or double tap can never apply twice. | M1 |

### Derived (never stored as truth)

| Concept | What it is |
|---|---|
| **Standings** | Pool tables computed from finished results and the rule set. |
| **Resolved sides** | The team a placeholder currently points to, or "not yet known". |
| **Conflicts** | Warnings computed from placements: team in two places at once, pitch double-booked, rest gap too short, playoff before its feeder matches end. |

## 3. Relationships

- A **tournament** has many **age groups**, **pitches**, and one **rule set**. It belongs to one **organiser**.
- An **age group** has many **pools**, **stages**, **team entries**, and **fixtures**.
- A **team entry** belongs to one age group and one **club**, and has at most one **pool placement**.
- A **fixture** belongs to one age group and one stage, has exactly two **sides**, and has at most one **placement**, one current **result**, and one **match status**.
- A **placeholder rule** points at either a pool position (a pool and a rank) or another fixture (its winner or loser). That is how brackets and placement games chain together.
- **Audit entries** reference whatever they changed (team entry, placement, fixture, result, notice).
- In M2, a **bulk operation** groups many **match changes**, and a **notice** may be attached to a match, a bulk operation, or the tournament.

## 4. Lifecycles

**Team entry:** confirmed → withdrawn. (Waitlisted, submitted, accepted and rejected arrive with online registration.)

**Age group:** setup (teams entered, pools placed) → draw locked (fixtures generated) → in play → complete.

**Fixture:**
1. *Unplaced*: exists, no time or pitch.
2. *Placed*: has a pitch and time.
3. *In progress*, then *finished* (has a result), or *not played* (forfeit or no-show, with a recorded outcome).
4. In M2: *postponed* (no new time yet), a *reschedule* is not a status: it gives the fixture a new placement and records a match change, *cancelled*.

Placement and status are independent: a fixture can be placed but not played, or finished and later moved in the record only through a logged correction.

**Result:** entered → (optionally) corrected. A correction replaces the current result and is audit-logged; derived data is recomputed and the changes previewed.

## 5. Rules and invariants

1. A team entry belongs to exactly one age group and one club.
2. In the MVP format, each age group has four pools of four, a Cup stage of eight and a Plate stage of eight.
3. A pool fixture's sides are always fixed team entries. A bracket fixture's sides are placeholder rules until their source is final.
4. A fixture has exactly two sides, and a team cannot play itself.
5. A fixture has at most one placement and one current result.
6. Standings, resolved sides and conflicts are always recomputed from stored facts, never edited by hand.
7. A correction that would change a bracket slot whose fixture is already finished is not applied silently: the organiser sees the consequence and confirms.
8. Warnings (same-club in a pool, schedule conflicts) never block; overrides are logged.
9. A knockout fixture that ends level needs extra-time or penalty information to name a winner; a pool fixture can end level.
10. Every state-changing action writes an audit entry, and every score save carries a save request key.
11. Withdrawing a team after lock does not delete its fixtures: they stay, flagged, until the organiser decides what to do (manual in the MVP).
12. A tournament, its age groups, teams and fixtures are visible only to its organiser and desk users; the public sees only published data.

## 6. Placeholder rules in detail

For the reference format, each age group's structure is written as data:

- **Pool stage:** four pools, each a single round robin among four teams.
- **Cup bracket:** quarter-finals take the top two from each pool (via the seeding map **[CONFIRM]**), then semi-finals and a final, plus placement games between losers until each team has a final position.
- **Plate bracket:** the same shape, taking the bottom two from each pool.

A placeholder such as "Winner of Cup QF2" resolves only when that fixture has a final result. "2nd in Pool B" resolves only when every fixture in Pool B is finished and the tiebreakers have produced a single order (a manual decision may be needed, which is logged). Until then the public site shows the rule in words, not a guessed team.

## 7. Deliberately left out

- **Player statistics and cross-tournament player identity.** Squads are per team entry (decision 0018); nothing links a player across tournaments.
- **Club accounts and permissions.** A club is only a name for now; later accounts attach to it.
- **Registration workflow** (submitted, waitlisted, rejected). Team entry carries only confirmed and withdrawn.
- **Competition-wide history across tournaments.** Each tournament is self-contained; the club entity is the only thing a future cross-tournament view would build on.

## 8. Open questions

- **Seeding map from pools to bracket slots** (e.g. A1 v B2) and whether the Plate mirrors the Cup. **[CONFIRM]**
- **Consolation path:** exactly which losers play which, and how many placing games each age group needs. **[CONFIRM]**
- **Tiebreaker order and the last-resort rule** (manual decision, drawing of lots). **[CONFIRM]**
- **Withdrawal after lock:** replace from a waitlist, or leave the pool short? Not needed in M1; the model keeps the fixtures and flags them.
- **Forfeit score and cancelled-knockout handling.** **[CONFIRM]**
- **Three-way ties on points:** whether head-to-head is repeated among the teams still tied. **[CONFIRM]**
- **Whether the rule set varies by age group** (for example a different match duration for U9). The model assumes tournament-level settings with standings visibility per age group; moving more settings to age-group level is a small change.

## 9. Mapping to requirements

| Concept | Main requirements |
|---|---|
| User, Desk access | A1 to A3 |
| Tournament, Age group, Pitch, Rule set | B1 to B4 |
| Club, Team entry | C1 to C7 |
| Pool placement, Draw lock | D1 to D6 |
| Fixture, Side, Placeholder rule | E1 to E5 |
| Placement, Conflicts | F1 to F4 |
| Result, Match status, Save request key | G1 to G6 |
| Standings | H1 to H3 |
| Match change, Bulk operation, Notice | I1 to I9 |
| Public views (all derived) | J1 to J9 |
| Audit entry | L1 to L2 |
