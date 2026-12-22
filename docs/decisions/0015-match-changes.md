# 0015: Match changes, notices and bulk tools

Status: accepted. Date: 22 December 2026.

## Context

Phase 10 (I1 to I9): reschedule, postpone or cancel a match; notices on the public site; a bulk shift and a pitch move, each with a preview. Notices are shown on the public site only: email, push and SMS stay out of scope (CLAUDE.md). The outcome-rule engine for cancelled matches and revert-as-a-unit for bulk changes are deferred. How a cancelled knockout is decided is unconfirmed (I5 [CONFIRM]), so the organiser decides each one by hand.

Built in three parts: statuses and changes (this record's first part), notices, bulk tools.

## Decision: statuses and changes

1. **Postponed and cancelled are states of a fixture** (`fixtures.state`: scheduled, postponed, cancelled). A reschedule is not a state (I1): it is a new placement plus a match change. The status shown is derived in this order:
   1. a result (finished, or not played for a forfeit);
   2. cancelled;
   3. postponed;
   4. kicked off (in progress);
   5. awaiting.
2. **Match changes** (`match_changes`) record each reschedule, postponement, cancellation and reinstatement: kind, the time and pitch before and after, who and when. Pitch names are copied, so a record survives a pitch being renamed or deleted.
   - Placing a match for the first time is not a change.
   - Moving a placed match is a reschedule.
   - Giving a postponed match a new time is a reschedule from the slot it had before it was postponed.
   Every change is also in the audit log.
3. **Postpone** takes the match off the schedule (no new time yet, I1) and keeps its match day; it stays in "To place". **Cancel** takes it off the schedule and out of "To place". Neither is allowed once the match has a result: clear the result at the desk first. **Reinstate** returns a postponed or cancelled match to scheduled, without a time. A cancelled match cannot be placed until it is reinstated.
4. **A cancelled match is decided by hand (I5).** The organiser records a forfeit or walkover at the desk (G3), which decides the bracket slot as any result does. Until then a cancelled knockout carries the flag `cancelled-unresolved`, shown on the desk and the schedule, so a bracket is never silently blocked. A cancelled pool match without a result leaves its pool incomplete, as an unplayed match does.
5. **Public site (I4).**
   - A rescheduled match shows its old time and pitch struck through before the new ones, and "Time changed Sat 16 Jan 08:40".
   - A postponed match reads "Postponed: new time to be confirmed"; a cancelled one reads "Cancelled".
   - A team's next match skips cancelled matches; a postponed next match says so.
6. A postponed or cancelled match counts as scheduled for the draw: unlocking and swaps are refused until it is reinstated (decision 0005 §4).

## Decision: notices

7. **A notice is text on the public site, nothing else** (I2, I3). None is ever emailed, pushed or texted. It is about one match (shown under that match wherever it is listed, including the team pages) or about the whole tournament (a banner at the top of every public page). It stays until it is cleared. Cleared notices are kept and audited, never deleted.
8. **Drafted with the change (I2).** Moving a placed or postponed match, or postponing, cancelling or reinstating a match, offers a notice with drafted text that the organiser edits, publishes or leaves out. During the tournament's days (today in its time zone is between the start and end dates) the notice is ticked by default; otherwise it starts unticked. The notice is saved in the same transaction as the change.
9. Notices are written and cleared on the schedule page. A tournament-wide notice can be written at any time.
10. Text is 1 to 500 characters after trimming, enforced by the schema and a database check.

## Decision: bulk changes

11. **Two operations (I6).** Both act on the matches kicking off on one day between two times, inclusive:
    - shift them by N minutes, earlier or later, on one pitch or every pitch;
    - move one pitch's matches to another pitch, at the same times.
    Postponing or cancelling several matches is done one at a time.
12. **Always previewed (I7).** The preview lists:
    - each match with its old and new slot;
    - the matches left where they are because they are under way or finished (I9: skipped, never moved);
    - the conflicts the change creates;
    - a drafted combined notice.
    The API computes it by applying the change in a transaction, building the schedule, and rolling back, so preview and apply can never disagree on conflicts. Conflicts warn and never block (rule 6).
13. **Applied as previewed, or not at all.** The preview carries a token, a fingerprint of the matches it moves and the slots they were in. Applying refuses with 409 if the schedule has changed since: preview again.
14. **One change (I8).** Applying writes one audit entry (`schedule.bulk`) with every match's old and new slot, the skipped matches and the conflicts accepted. Each match also gets a reschedule record, so the public pages show its old time struck through. The change publishes at most one notice, tournament-wide.
15. **Undo is the opposite change (I8).** Shift by minus N over the moved range, or move back to the first pitch. There is no revert-as-a-unit (deferred).
16. The selection and new slots are a pure engine function (`planBulk`, with `oppositeOperation`); the API turns the day and times into instants in the tournament's time zone.

## Consequences

- Migration `20261222160000_match_changes`.
- `POST /api/tournaments/:t/fixtures/:f/postpone`, `/cancel`, `/reinstate`.
- Desk fixtures carry `lastChange` and the new statuses.
- Migration `20261222170000_notices`. `GET`/`POST /api/tournaments/:t/notices`, `POST .../notices/:n/clear`. Placement and status changes take an optional `notice`. Desk fixtures carry their notices.
- `POST /api/tournaments/:t/schedule/bulk/preview` and `POST .../schedule/bulk` (with the preview's token and an optional notice).
