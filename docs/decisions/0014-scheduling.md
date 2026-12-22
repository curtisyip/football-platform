# 0014: Scheduling

Status: accepted. Date: 22 December 2026.

## Context

Phase 9 (F1 to F4): the organiser places each match on a pitch at a time with a slot picker. The view warns, without blocking, when a team plays twice at once, a pitch is double-booked, a team's rest is shorter than the minimum, or a playoff is placed before the matches it waits for end. Any warning can be overridden. Unplaced matches are listed per age group with how many remain. Drag-and-drop, an auto-scheduler and the kick-off window check stay deferred (CLAUDE.md).

Match length and the minimum rest gap are rules the organiser has not confirmed (B3 [CONFIRM]).

## Decision

1. **A placement is a pitch and a kick-off** on the fixture (`pitch_id`, `starts_at`), both set or both empty (database check). Fixtures, placements and results stay separate (rule 4): placing changes neither the pairing nor the result. A fixture has at most one placement (domain model).
2. **Times are entered and shown in the tournament's time zone.** The organiser picks a local date and time; the API turns it into an instant with the zone's rules (`fromZoned`), and shows instants back as local date and time (`toZoned`). A time skipped by a daylight-saving change moves forward by the change; a time that happens twice takes the first. Both are tested.
3. **Placing sets the match day** (decision 0012 §7) to the kick-off's local date, so leagues and tournaments list matches by day the same way. Taking a match off the schedule keeps its match day; the organiser can clear it on the age group page.
4. **Rules (B3, [CONFIRM]):** match length 30 minutes and minimum rest 30 minutes by default, tournament-level, set on the rules screen. A match occupies its pitch from kick-off for the match length; rest is the time from one match's end to the team's next kick-off. Rest exactly at the minimum is fine. Different lengths per age group would be a small change if the organiser needs them (domain model, open question).
5. **Conflicts are computed by the engine** (`scheduleConflicts`, pure, times in milliseconds):
   - **team clash:** a team known to play both matches, and they overlap;
   - **pitch clash:** two matches overlap on one pitch; back-to-back is fine;
   - **rest gap:** a team's two matches are closer than the minimum rest;
   - **before feeder:** a match kicks off before a match it takes teams from ends. Feeders come from the structure (`fixtureFeeders`): the matches whose winner or loser it takes, and every match of a group whose positions it takes (so a Cup quarter-final waits for both pools). A feeder that is not placed yet cannot be checked.
   Teams not decided yet (placeholders) are left out of the team checks.
6. **Warn, don't block (F2, F3, rule 6).** The slot picker shows the warnings for the chosen slot as the organiser picks it, computed in the browser with the same engine on local wall-clock times. The button then reads "Place anyway". The API re-checks with real instants and returns the warnings for the saved match. Its `fixture.place` audit entry records the placement before and after and the warnings the organiser went ahead despite. A date outside the tournament's dates is also a warning.
7. **What a placement holds back.** A placed match counts as scheduled: unlocking the draw and swapping teams are refused until it is taken off (decision 0005 §4). A pitch or venue with matches placed on it cannot be deleted.
8. **The schedule page** (`/tournaments/:id/schedule`): warnings first, then "To place" (count per age group, F4, filter by age group), then "Placed" by day and kick-off. Each match opens the slot picker: pitch, date (default its match day or the first day), kick-off (default when the pitch is next free that day, or 09:00).

## Consequences

- Migration `20261222150000_scheduling`.
- `GET /api/tournaments/:t/schedule`, `PUT /api/tournaments/:t/fixtures/:f/placement` with `{ placement: { pitchId, date, time } | null }`.
- Desk fixtures carry their placement. The desk, the public matches page and pool pages show each placed match's kick-off and pitch ("09:00 · Pitch 1") and list matches in kick-off order within a day. The public team page's next match shows day, time, pitch and venue. The matches page says "Kick-off times are New Zealand time." once any match is placed, and keeps "Times and pitches have not been published yet." until then. Pitch names that are bare numbers read "Pitch 3" everywhere.
- The data load still ignores time and pitch columns (decision 0010 §8); loading a real schedule can follow once an event's schedule is available to copy.
- Open with the organiser: match length and rest gap, and whether they differ by age group.
