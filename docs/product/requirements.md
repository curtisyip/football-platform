# Requirements: Tournament MVP (v0.1)

Status: draft, derived from `product-brief.md`. Rules marked **[CONFIRM]** depend on the organiser and must be configurable, not hard-coded. Requirement IDs are stable references for tests and commits.

## 1. Purpose and scope

Deliver a web-based tournament management tool, proven first by a **shadow run** of the Auckland International Youth Elite Cup (U9 to U12) alongside Cup Manager, then by a live tournament.

**In scope:** organiser accounts (email and password), manual team entry, pool placement and seeded draw, pool fixtures, Cup/Plate brackets with resolving placeholders, manual match placement with conflict warnings, central score desk, configurable standings, match status changes with a small bulk tool and notices, mobile-first public site with team pages, CSV export, audit log; team managers with player squads and referees with match appointments (decision 0018).

**Out of scope:** player fields beyond decision 0018, file uploads, statistics beyond decision 0019, club accounts, online registration, payments, push/SMS/email to parents, pitch-side score entry, offline desk mode, auto-scheduler, seasons (carry-over, promotion and relegation), discovery/matchmaking, magic-link login, CSV import UI.

## 1a. Milestones

**Milestone 1, shadow-ready.** Enough to replay the Elite Cup and pass the correctness gate: A1-A3, B1-B4, C2-C7, D3-D6, E1-E5, G1-G5, H1-H3, J1-J3, J5-J9, L1, including the data load script (C7).

**Milestone 2, live-ready.** What an organiser needs to run a real event: D1 and D2 (seeded draw), F1-F4 (scheduling), I1-I9 (match changes, notices, bulk tool), K1 (exports), tested backup restore, and the reliability rehearsal.

IDs marked *(Deferred)* are intentionally not in either milestone.

## 2. Glossary

- **Tournament:** one event, owned by an organiser.
- **Age group:** a division (e.g. U10) with its own teams, pools and brackets.
- **Pool:** a small round-robin group within an age group (default: 4 pools of 4).
- **Bracket:** knockout structure. **Cup** takes qualifying finishers, **Plate** takes the rest. Each includes placement games.
- **Placeholder:** a bracket slot defined by a rule ("Winner QF1", "2nd in Pool A") that resolves to a team when results allow.
- **Fixture:** a pairing (home, away, stage). **Slot:** a time on a pitch. **Match:** a fixture placed in a slot, with a status and result.
- **Desk:** the central score-entry screen.
- **Notice:** an organiser message shown on the public site.
- **Snapshot:** a static copy of public data published on every change.

## 3. Roles

| Role | Can do |
|---|---|
| Organiser | Everything within their tournaments |
| Desk volunteer | Enter and correct scores, view schedule. No setup, draw or schedule changes |
| Team manager | Add, edit and remove the players of the teams they manage (P1 to P4). Nothing else |
| Referee | See the matches they are appointed to (R1 to R3). Nothing else |
| Public (no account) | Read public pages only |

Permissions are checked per action in the service layer, not in the UI.

## 4. Functional requirements

### A. Accounts

- **A1** As an organiser or desk volunteer, I sign in with email and password (standard library, hashed passwords). Accounts are created by hand by the developer or organiser. *(Magic-link login is deferred to online registration.)*
- **A2** *(Milestone 1.)* The organiser creates desk volunteer accounts by hand. In the shadow run the developer or organiser enters replayed scores. *(Invitation email flow deferred.)*
- **A4** The organiser creates team manager and referee accounts in the app, gets a one-time password to pass on, and can make a new one for accounts that only work in their tournaments (decision 0018).
- **A3** Every tournament belongs to one organiser; a user cannot read or edit another organiser's tournament. *Test:* cross-tenant access returns not found.

### B. Tournament setup

- **B1** I can create a tournament with name, dates, venue(s), and pitches.
- **B2** I can add age groups, each with a team cap and a structure of stages (decision 0012): round-robin groups of any size, played once or more, and single matches, each slot fed by a team, a group position or a match result. Two templates fill it in: 16 teams in 4 pools of 4 with Cup 8 and Plate 8, and one group of 3 to 16 teams with a final between 1st and 2nd (decision 0011). A preview shows fixtures and games per team before the draw is locked.
- **B5** A league runs the same stages over weeks: group rounds are given match days, inter-group rounds pair teams across groups, and the desk and public site list matches by match day (decision 0012).
- **B3** I can set, per tournament: points for win/draw/loss **[CONFIRM]**, tiebreaker order and three-way tie handling **[CONFIRM]**, whether a level pool match goes to a shoot-out and its points (decision 0011: 3 and 0), forfeit score **[CONFIRM]**, the pool-to-bracket seeding map **[CONFIRM]**, minimum rest gap between a team's matches, and match duration. All settings are tournament-level; only standings visibility (B4) is per age group. Revisit if the organiser needs per-age-group values.
- **B4** I can set per age group whether standings are shown publicly. Default: shown. **[CONFIRM]**

### C. Teams

- **C1** *(Deferred as a UI; milestone 1 uses a one-off import script.)* A one-off script loads the organiser's sample data (club, team name, age group, seed, contact) with row-level error reporting. An import screen with preview is added when other organisers need to load their own teams.
- **C2** I can add, edit, and withdraw a team manually. Each team has a status (confirmed, withdrawn).
- **C3** Every team belongs to a club entity, created from the club name, with a duplicate-name warning. Duplicates are corrected directly in the database for now. *(Merge action deferred.)*
- **C4** I can edit a team after the draw. Changes that affect fixtures show their consequences before saving (see D4).
- **C5** Player data is limited to decision 0018: full name, birth date, shirt number, passport number and expiry, and whether the organiser checked the passport. Birth dates and passport details are never public.
- **C6** A development seed script generates 4 age groups of 16 teams, including deliberately messy rows (similar club names, a missing seed, same-club teams). It is for development and tests only.
- **C7** *(Milestone 1.)* The data load script loads the organiser's teams and pool placement, locks the draw so the generator creates fixtures, then matches the organiser's schedule and result rows to the generated fixtures (by age group, pool and team pair) and applies placements and results. Rows that match no generated fixture, and generated fixtures with no matching row, are reported as mismatches; this doubles as a check on fixture generation.

### D. Draw

- **D1** *(Milestone 2.)* I can rank teams within an age group (seed column or drag to rank).
- **D2** *(Milestone 2.)* The system proposes a draw using pots (seeds 1-4 pot 1, 5-8 pot 2, and so on), one team per pool per pot, random order within a pot. With no seeds, it falls back to a random draw. *Test:* the same random seed reproduces the same draw.
- **D3** I can move teams between pools manually. Two teams from the same club in one pool shows a warning, not a block.
- **D4** I can lock the draw. After locking, moving a team shows what it will change (fixtures regenerated, matches already placed, results affected) and requires confirmation.
- **D5** Every draw change is logged with who, what, and when.
- **D6** *(Milestone 1.)* I can place teams into pools manually, or load an existing draw by script, without running the seeded draw. This is how the Elite Cup shadow run starts.

### E. Fixtures and brackets

- **E1** On lock, group fixtures are generated automatically (single round robin by default; a group can play more than one round robin).
- **E2** On lock, every stage's fixtures are generated: group round robins and single matches, with placeholders for slots fed by earlier groups or matches (decision 0012; Cup and Plate brackets are one template).
- **E3** Placeholders resolve automatically when the feeding results are final. *Acceptance:* entering the last pool result fills the bracket slots; correcting a result updates downstream slots and shows what changed.
- **E4** If a correction changes a resolved bracket slot whose match is already finished, the system blocks silent change and asks the organiser to confirm.
- **E5** Pool-to-bracket seeding **[CONFIRM]** is a configurable mapping (e.g. A1 v B2) with a sensible default.

### F. Scheduling (manual)

- **F1** I can place a fixture into a time and pitch using a slot picker (choose pitch and time). *(Drag-and-drop is deferred.)*
- **F2** The view warns, without blocking, on: team in two matches at once, pitch double-booked, rest gap below the configured minimum, and a playoff placed before its feeder matches end. *(Kick-off window check deferred.)*
- **F3** I can override any warning.
- **F4** Unplaced fixtures are listed per age group, and I can see how many remain.

### G. Score desk

- **G1** I can find a match by pitch, age group, team, or "awaiting result".
- **G2** I can enter two scores and confirm in three taps or fewer after finding the match.
- **G3** Match states: scheduled, in progress, finished, not played (forfeit or no-show). Knockout matches also record extra time and/or penalties to determine a winner; pool matches record a shoot-out when the tournament plays them (decision 0011). Forfeit score **[CONFIRM]** is configurable.
- **G4** I can correct a result. The system recomputes standings and downstream placeholders and shows the changes before applying. Every change is audit-logged.
- **G5** Every score save shows saved or failed. A failed entry stays on screen, retries automatically after a short drop, and can be retried manually. Each save carries an idempotency key so retries and double taps never apply twice. A "no connection" indicator is shown. There is no offline queue in the MVP; the fallback is a printed match sheet entered in a batch (see K1).
- **G6** *(Deferred: there is one desk in the MVP. Conflicting entries from several desks matter only with pitch-side entry.)*

### H. Standings

- **H1** Pool standings compute from finished matches using the configured points and tiebreaker order. Default order **[CONFIRM]**: points, head-to-head points, head-to-head goal difference, head-to-head goals scored, overall goal difference, goals scored, then manual decision. When more than two teams are tied on points, the head-to-head criteria use only the matches among the tied teams; if that separates some teams but not all, the head-to-head criteria are reapplied to the teams still tied before moving on. **[CONFIRM]**
- **H2** If teams are still tied after all rules, the organiser is prompted to resolve the tie, and the decision is logged.
- **H3** Standings are computed by the pure engine package, with no database access, and are exhaustively unit-tested.

### I. Match changes, notices, bulk tool

- **I1** I can reschedule, postpone, or cancel a match. *Postponed* (no new time yet) and *cancelled* are match statuses. A *reschedule* gives the match a new placement and records a match change with the old and new time and pitch; it is not a separate status.
- **I2** Changing a match drafts a notice (editable text). I can send or skip it. Default is send during live days.
- **I3** Match notices appear on the match and on the pages of the teams involved. A tournament-wide notice appears as a banner on every public page.
- **I4** The public site shows the old time struck through, the new time, and when it changed.
- **I5** Cancelling a match is handled by recording a manual forfeit or walkover result (G3) and, where a bracket slot is affected, the organiser sets the slot by hand; the action is logged. The system never leaves a bracket silently blocked: a cancelled knockout match is flagged until resolved. *(Outcome-rule engine deferred until real cases are seen.)* **[CONFIRM]**
- **I6** Bulk operations: shift a time range by N minutes, and move all of one pitch's matches to another pitch. Cancelling or postponing several matches is done by repeating the single-match action. *(Other bulk operations deferred.)*
- **I7** Every bulk operation shows a preview (matches affected, new times, conflicts created) before applying.
- **I8** A bulk operation produces one combined notice and is logged as one change. It is reversed by applying the opposite operation (for example shift by minus N, or move back to the original pitch). *(Revert-as-a-unit mechanism deferred.)*
- **I9** Bulk operations skip or warn on matches in progress or finished.

### J. Public site

- **J1** Public pages: tournament home, age group, pool, bracket, fixtures by day and pitch, and a team page. No login.
- **J2** Each team, pool and bracket has a stable, shareable URL. Pages include link-preview metadata (title, description, image) on a best-effort basis; a working preview card in WhatsApp or other apps is not an MVP acceptance requirement and is not tested in any spike or rehearsal.
- **J3** A team page shows that team's next match first, then its pool fixtures, results, standings position, and bracket path including placeholders.
- **J4** A parent can follow teams with a star; followed teams are saved in the browser only and shown first (decision 0019).
- **J5** Every page shows a "last updated" time and any active notices.
- **J6** Standings are hidden for age groups where B4 is off; scores are still shown.
- **J7** Public pages are rendered as HTML by the API and served through a CDN, with short cache lifetimes, and are refreshed when the organiser saves a change.
- **J8** If the application or database is unavailable, the CDN serves the last cached copy of each public page (serve-stale on origin error), with the correct "last updated" time. Confirm this works on the chosen host in the hosting spike at the start of Phase 6 (decision 0002); if it does not, publish a snapshot of rendered pages to object storage on every change as the fallback.
- **J9** Each page shows a "last updated" time and a refresh control. With JavaScript, the page refreshes itself when the tournament changes, checked every 30 seconds while visible (decision 0019).
- **J10** The public site follows the Cup Manager event sites' layouts: match cards, a games table with filters for day, age group and pitch, a match page, a results home with counters and progress by day, team search, and group tables (decision 0019).
- **J11** The organiser picks a colour theme per tournament from preset themes that pass WCAG AA contrast.
- **J12** The organiser may give a club a logo by pasting an https image link; clubs without one show their initials.
- **J13** The desk may record each goal's scorer (a squad player, an own goal, or unknown), never more scorers than goals. The public site shows statistics and computed awards, and shows scorers by name only when the tournament's "show goal scorers publicly" setting is on (off by default **[CONFIRM]**).

### K. Export and fallback

- **K1** I can export schedule, results, and standings per age group as CSV, and view a print-friendly page that the browser can print or save as PDF. *(A generated PDF is deferred.)*
- **K2** *(Deferred: rely on the automated database backups in N12, with a restore tested before the first live event.)*

### P. Players (decision 0018)

- **P1** A team manager or the organiser adds, edits and removes a team's players. Shirt numbers are unique in a team.
- **P2** Only the organiser marks a player's passport as checked; changing the passport details clears it.
- **P3** Warnings, never blocks: a missing or expiring passport, and a birth date before the age group's "born on or after" date **[CONFIRM]**. The organiser's squads page lists every team's players, passports checked and still to check, and warnings, for the whole tournament.
- **P4** The public team page lists the squad: full names and shirt numbers.

### R. Referees (decision 0018)

- **R1** The organiser adds referees to a tournament and removes them.
- **R2** The organiser appoints one referee to each match, with a warning when a referee's matches overlap.
- **R3** A referee sees their appointed matches: time, pitch, venue, teams and state.
- **R4** Printable match sheets, one match per page: the match, its referee, score boxes (and penalties in a knockout), both squads by shirt number with columns for goals and cards, and lines to sign. The organiser prints all of them, one age group's or one referee's; a referee prints their own. The browser prints them (K1); there is no generated PDF.

### L. Audit

- **L1** Draw changes, score entries and corrections, match status changes, bulk operations, and notices are logged with user, time, before and after values.
- **L2** *(Deferred: the log is written in full and queried directly in the database; a viewer screen comes later.)*

## 5. Non-functional requirements

Numbers are starting targets to be validated in the reliability rehearsal.

| ID | Requirement |
|---|---|
| N1 | Public page loads under 2 seconds on a throttled mobile connection (approx. 3G Fast), with under 150 KB of JavaScript on first load **[target]** |
| N2 | Public pages work with JavaScript disabled for core content (fixtures, results) |
| N3 | Public site stays readable if the application or database is down: the CDN serves the last cached pages (snapshots in object storage if the Phase 6 hosting spike shows serve-stale is not available) |
| N4 | Rehearsal load: 190 matches, ~64 teams, 500 concurrent public viewers, desk entering 1 score every 10 seconds, no errors **[target]** |
| N5 | An entered score is never lost silently: a failed save stays visible and retryable |
| N6 | Saving a score updates the public pages within 60 seconds under normal conditions |
| N7 | Standings and bracket results match the organiser's reference for all four age groups (see section 7) |
| N8 | Every state-changing action is audit-logged |
| N9 | Mobile-first layout, usable one-handed at 360 px width, touch targets at least 44 px |
| N10 | Accessible: keyboard operable organiser screens, sufficient contrast on public pages |
| N11 | Personal data limited to adults' contact details; stored encrypted at rest and in transit; retained only as long as the organiser needs it **[CONFIRM against NZ Privacy Act 2020]** |
| N12 | Daily automated database backups; a restore tested before the first live event |
| N13 | Hosting region near New Zealand (e.g. Sydney) where available **[CONFIRM provider]** |

## 6. Architecture constraints

- Two apps in a pnpm monorepo: `apps/api` (NestJS, REST, renders public HTML) and `apps/web` (React with Vite, organiser app), plus `packages/engine` and `packages/schemas` (shared Zod schemas and types used by both apps).
- OpenAPI/Swagger documentation from NestJS is optional. A generated API client is deferred; shared schemas cover the typing between apps.
- Controllers are thin: authorise, call a service, return. Business logic lives in services; only services call Prisma.
- `packages/engine` is pure TypeScript with no I/O and is used by both apps: the browser for instant warnings and previews, the server as the authority.
- PostgreSQL with Prisma. Scheduling, fixtures, and results are separate domain concepts.
- Teams belong to a club entity; tournaments belong to an organiser.
- Rules marked **[CONFIRM]** are configuration, never constants in code.
- MVP format: exactly 16 teams in 4 pools of 4 per age group.
- No outbound email, queues, workers, Redis, or heavy cloud infrastructure until a requirement demands them.

## 7. Acceptance: shadow run

1. **Correctness gate:** import the Elite Cup draw; standings and bracket outcomes match the organiser's reference across all four age groups for every replayed result. Each difference is recorded as engine bug or rule difference.
2. **Speed:** timed tasks (build one age group's schedule, shift a pitch by 45 minutes, correct a wrong score) compared against a Cup Manager baseline.
3. **Findability:** most test parents find their team's next match in under 10 seconds on a phone over mobile data.
4. **Reliability:** rehearsal per N4, including a dropped desk connection (paper fallback) and an application outage.
5. **Sign-off:** organiser agrees after several days of matching output.

## 8. Open items for the organiser

Answered by the 2026 event and the organiser (decision 0011): tiebreaker order, points system, forfeit score; a final always has a winner; a level group match goes to a shoot-out, 3 points to the winner and 0 to the loser. Still open: the 2027 format (the organiser does not know it yet, so nothing is built for it); pool-to-bracket seeding; consolation path details; forfeit score; cancelled knockout outcome; whether standings are public for U9 to U12; how the draw and seeds are produced today; how clubs with several teams are handled; data sharing and checker. How three-way ties on points are broken (does head-to-head repeat among the teams still tied?).

## 9. Deferred

Online registration (club admin and coach paths, open or invite code, manual or auto-accept with waitlist) and magic-link login, pitch-side score entry, per-club invitations, offline desk mode, notifications, payments, auto-scheduler, CSV import screen, club merge action, drag-and-drop scheduling, kick-off window warnings, outcome rules for cancelled knockout matches, revert-as-a-unit for bulk changes, other bulk operations, audit log viewer, generated PDF and app-level backup/restore, generated API client, club accounts, player records beyond decision 0018, seasons, promotion and relegation, discovery, guaranteed link-preview cards (J2 keeps the metadata as best effort).
