# 0018: Team managers, players and referees

Status: accepted. Date: 23 December 2026.

## Context

The owner asked (23 December 2026) for:

- a **team login**, so a team can add its players and their passports;
- a **referee login**, so a referee can see the matches they are appointed to.

Until now CLAUDE.md and the requirements ruled out players, rosters and club accounts, and any children's data (C5, rule 11). The owner was told about the conflict and decided: "add them both. don't worry about MVP. i want to build as much as we can". CLAUDE.md and the requirements are updated to match this decision.

The owner chose:

- **Passport:** details only, no file upload for now.
- **Player details:** full name, birth date and shirt number.
- **Public site:** full names and shirt numbers on the team page.
- **Accounts:** the organiser creates them in the app.

## Decision

1. **Two new roles:** `TEAM_MANAGER` and `REFEREE`, next to `ORGANISER` and `DESK`.
   - An account has one role. An email already used by another role is refused.
   - Neither role can see a tournament's setup, the desk or the schedule. Every other route stays organiser- or desk-only, as before.
2. **Accounts are created by the organiser in the app.** There is no outbound email (CLAUDE.md, Auth).
   - The organiser enters a name and email. The API creates the account with a random password and shows it **once**. The organiser passes it on themselves.
   - If an account with that email and role already exists, it is just given access, and no password is shown.
   - "New password" makes a fresh one-time password and signs the account out everywhere. An organiser may only do this for an account whose every access is in their own tournaments, so one organiser can never take over another's manager or referee.
   - Removing access leaves the account in place: it may manage teams for other organisers.
   - Account creation, access and new passwords are all audited. Names and emails are recorded as "changed", never by value.
3. **Team managers** (`team_managers`: team, user).
   - A manager may manage several teams, and a team may have several managers.
   - The manager's home page lists their teams. Each team opens its squad.
4. **Players** (`players`: team, full name, birth date, shirt number, passport number, passport expiry, passport checked at and by).
   - The manager and the organiser can add, edit and remove players.
   - Shirt numbers are 0 to 99 and unique in a team. The database refuses a duplicate.
   - **Passport details only:** a number (up to 40 characters) and an expiry date. No file upload or storage (see 7).
   - **Passport checked** is set by the organiser only. Changing the passport number or expiry clears it.
   - **Warnings, never blocks:**
     - a passport that expires before the tournament ends, or is missing;
     - a player born before the age group's "born on or after" date, when the organiser has set one.
     - The organiser sets that date per age group **[CONFIRM]**, because age cut-offs differ by event.
   - The organiser's **squads page** (`GET /api/tournaments/:id/squads`) shows, for every team in the tournament: player and manager counts, passports checked and still to check, and the warnings. It shows no birth dates or passport numbers of its own, only the warning messages the team page already shows.
5. **Privacy (rule 11, as changed).**
   - Player details are children's personal data. Collect only these fields. Do not add others (no photos, addresses, schools, medical or parents' details) without asking.
   - **Public:** only the full name and shirt number, on the team page, as the owner chose. Every public page already carries `noindex`.
   - **Never public, never in exports:** birth dates and passport details.
   - **Audit:** the full name, birth date and passport details are recorded as "changed", never by value. The shirt number and the passport check are recorded by value.
   - A team's players are deleted with the team's age group. No automatic retention is built: the organiser removes them after the event **[CONFIRM]**.
   - The NZ Privacy Act 2020 review (open items) must happen before real players are loaded.
6. **Referees** (`referee_access`: tournament, user; `referee_appointments`: match, user).
   - The organiser adds referees to a tournament and appoints one referee to each match.
   - A **warning, not a block:** one referee appointed to two matches whose times overlap, using the tournament's match length. The pure check is in the engine.
   - Removing a referee from a tournament also removes their appointments there. The audit records which ones.
   - Unlocking a draw deletes its fixtures, so their appointments are held (`held_referee_appointments`) until the next lock. A held appointment returns to the new match with the same code and the same teams or sources. Otherwise it is dropped with a warning. A swap after lock does the same for the two pools' matches. The swap and lock previews say how many appointments are affected.
   - The referee's home page lists their appointed matches in every tournament, in kick-off order: tournament, age group, match label, teams or their placeholders, date, time, pitch and venue, and the match state.
   - Referees are adults. Their names are not shown publicly.
   - **Match sheets** (R4): one printed page per match, for the organiser (all matches, one age group or one referee) and for a referee (their own). They show the squads' names and shirt numbers only, the same as the public team page. Cancelled matches are left out.
7. **Not built:**
   - passport image upload or storage;
   - age checks against any national register;
   - managers entering scores;
   - assistant referees and referee availability;
   - referee pay;
   - anything sent to players, parents or referees.

   Ask before adding any of them.
