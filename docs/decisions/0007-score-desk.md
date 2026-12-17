# 0007: Score desk, results and corrections (Phase 4)

Status: accepted. Date: 17 December 2026.

## Context

Phase 4 builds the central score desk (G1 to G5), result corrections with a preview (G4), manual tie decisions (H2), the forfeit score (B3) and desk access for volunteers (A2; decision 0004 §3 deferred it to this phase). A result is separate from a fixture and from its placement (domain model principle 1). Standings are derived (principle 3). Brackets arrive in Phase 5, so a correction preview shows standings changes now and bracket changes from Phase 5.

## Decisions

### 1. Desk access (A2)

- The organiser grants a desk account access to one tournament by email, on the tournament page. The account must already exist with the desk role (accounts are made by hand, A1). Removing access is immediate. Both are audited.
- A desk user can, in tournaments they have access to: list fixtures and standings, enter and correct results, and mark a match as kicked off. Nothing else: setup, draw, rules and tie decisions stay with the organiser. Anything outside their access is "not found" (A3).

### 2. Results (G3)

- A fixture has at most one current result (domain rule 5). A result is either **played** (two scores) or **not played: forfeit**, naming the team that forfeited.
- A forfeit records the tournament's forfeit score as goals: the other team wins by that many to nil. Default **3-0 [CONFIRM]**, set with the other rules (B3). The goals are stored when the forfeit is entered; changing the setting later does not rewrite past results.
- Extra time and penalties apply to knockout matches only and arrive with brackets in Phase 5.
- **Kicked off (in progress):** the desk can mark a match as kicked off, and undo that. A match with a result is finished or not played; one marked kicked off without a result is in progress; otherwise it is awaiting kick-off.
- A result can be cleared (entered on the wrong match). Clearing is a correction.

### 3. Saves are idempotent (G5, rule 10)

- Every save carries a save key (a UUID made by the browser for that entry). Retries and double taps reuse the key.
- The server records each key with the fixture and a fingerprint of what was asked. A repeated key with the same request returns the current state as success and changes nothing. The same key with a different request is refused (409).
- The key is checked before anything else, so a retry of a save that did succeed (the reply was lost) is reported as saved, not as a conflict.

### 4. Versions and corrections (G4)

- Each fixture carries a result version, which goes up on every change (enter, correct, clear). A save names the version it was based on. If the fixture has moved on (someone else saved first), the save is refused (409) with the current result, and nothing is overwritten.
- A first entry needs no preview: find the match, type two scores, save (G2).
- A **correction** (changing or clearing an existing result) shows a preview first: how the pool's standings change (positions, points, whether the pool becomes complete or incomplete). It is applied only on confirm, against the version previewed (rule 7).
- Every change is audited with before and after (L1).

### 5. Desk screen (G1, G5)

- The desk lists every fixture of the tournament and filters on the screen by age group, team, and "awaiting result". There are at most about 190 matches, so filtering in the browser is instant. Filtering by pitch arrives with placements (Phases 7 and 9).
- Each entry shows saving, saved or failed. A save that fails for want of a connection or a server error is retried automatically after 1, 2 and 4 seconds, then stays on screen as failed with a Retry button. A refusal (409, 400) is shown at once with the reason and is not retried.
- Failed and unsaved entries are also kept in the browser's local storage, so a reload or a closed tab shows them again for retry. This is not an offline queue: nothing is sent without the desk pressing Retry after the automatic attempts.
- A "No connection" indicator shows when the browser reports being offline or the last attempt could not reach the server.

### 6. Tie decisions (H2)

- When a pool is complete and its standings report an unresolved tie, the organiser sets the order of the tied teams. The decision is stored for that pool and that exact set of teams, and audited. A later decision for the same set replaces it.
- If results change so that a different set of teams is level, the stored decision no longer applies (decision 0006 §3) and the organiser is asked again.

### 7. Guards

- Unlocking a draw or swapping teams is refused once any affected fixture has a result or has kicked off (decision 0005 §4 named the guard to extend).

## Revisit when

- The organiser confirms the forfeit score, or needs a walkover counted differently from a forfeit.
- Pitch-side entry or several desks are added (G6): versions already prevent silent overwrites, but conflicting entries would need a review screen.
