# 0015: Match changes, notices and bulk tools

Status: accepted (part 1: statuses and changes). Date: 22 December 2026.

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

## Consequences

- Migration `20261222160000_match_changes`.
- `POST /api/tournaments/:t/fixtures/:f/postpone`, `/cancel`, `/reinstate`.
- Desk fixtures carry `lastChange` and the new statuses.
