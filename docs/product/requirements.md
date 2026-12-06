# Requirements: Tournament MVP (v0.1)

Status: draft, derived from `product-brief.md`. Rules marked **[CONFIRM]** depend on the organiser and must be configurable, not hard-coded. Requirement IDs are stable references for tests and commits.

## 1. Purpose and scope

Deliver a web-based tournament management tool, proven first by a **shadow run** of the Auckland International Youth Elite Cup (U9 to U12) alongside Cup Manager, then by a live tournament.

**In scope:** organiser accounts, CSV team import, seeded draw, pool fixtures, Cup/Plate brackets with resolving placeholders, manual match placement with conflict warnings, central score desk, configurable standings, match status changes with bulk tool and notices, mobile-first public site with team pages, exports, audit log.

**Out of scope:** players, rosters, statistics, club accounts, online registration, payments, push/SMS/email to parents, pitch-side score entry, auto-scheduler, leagues/seasons, discovery/matchmaking, a separate API.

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
| Public (no account) | Read public pages only |

Permissions are checked per action in the service layer, not in the UI.

## 4. Functional requirements

### A. Accounts

- **A1** As an organiser, I sign in with an email magic link, so I have no password to forget.
- **A2** As an organiser, I can invite a desk volunteer to a tournament with the desk role.
- **A3** Every tournament belongs to one organiser; a user cannot read or edit another organiser's tournament. *Test:* cross-tenant access returns not found.

### B. Tournament setup

- **B1** I can create a tournament with name, dates, venue(s), and pitches.
- **B2** I can add age groups, each with a team cap, pool count, and bracket format. Default: 16 teams, 4 pools, Cup 8, Plate 8.
- **B3** I can set, per tournament: points for win/draw/loss **[CONFIRM]**, tiebreaker order **[CONFIRM]**, minimum rest gap between a team's matches, and match duration.
- **B4** I can set per age group whether standings are shown publicly. Default: shown. **[CONFIRM]**

### C. Teams

- **C1** I can import teams from CSV (club, team name, age group, contact name/email/phone, optional seed). *Acceptance:* a preview shows valid rows, errors per row, and duplicates before anything is saved; nothing is saved until I confirm.
- **C2** I can add, edit, and withdraw a team manually. Each team has a status (confirmed, withdrawn).
- **C3** Every team belongs to a club entity, created from the imported club name, with duplicate-name warnings and a merge action.
- **C4** I can edit a team after the draw. Changes that affect fixtures show their consequences before saving (see D4).
- **C5** No player data is collected or stored.

### D. Draw

- **D1** I can rank teams within an age group (seed column or drag to rank).
- **D2** The system proposes a draw using pots (seeds 1-4 pot 1, 5-8 pot 2, and so on), one team per pool per pot, random order within a pot. With no seeds, it falls back to a random draw. *Test:* the same random seed reproduces the same draw.
- **D3** I can move teams between pools manually. Two teams from the same club in one pool shows a warning, not a block.
- **D4** I can lock the draw. After locking, moving a team shows what it will change (fixtures regenerated, matches already placed, results affected) and requires confirmation.
- **D5** Every draw change is logged with who, what, and when.

### E. Fixtures and brackets

- **E1** On lock, pool fixtures are generated automatically (single round robin by default).
- **E2** On lock, empty Cup and Plate brackets with placement games are generated for each age group, using placeholder rules.
- **E3** Placeholders resolve automatically when the feeding results are final. *Acceptance:* entering the last pool result fills the bracket slots; correcting a result updates downstream slots and shows what changed.
- **E4** If a correction changes a resolved bracket slot whose match is already finished, the system blocks silent change and asks the organiser to confirm.
- **E5** Pool-to-bracket seeding **[CONFIRM]** is a configurable mapping (e.g. A1 v B2) with a sensible default.

### F. Scheduling (manual)

- **F1** I can place a fixture into a time and pitch via a schedule view (drag or slot picker).
- **F2** The view warns, without blocking, on: team in two matches at once, pitch double-booked, rest gap below the configured minimum, match outside a day's kick-off window, and a playoff placed before its feeder matches end.
- **F3** I can override any warning.
- **F4** Unplaced fixtures are listed per age group, and I can see how many remain.

### G. Score desk

- **G1** I can find a match by pitch, age group, team, or "awaiting result".
- **G2** I can enter two scores and confirm in three taps or fewer after finding the match.
- **G3** Match states: scheduled, in progress, finished, not played (forfeit or no-show). Knockout matches also record extra time and/or penalties to determine a winner. Forfeit score **[CONFIRM]** is configurable.
- **G4** I can correct a result. The system recomputes standings and downstream placeholders and shows the changes before applying. Every change is audit-logged.
- **G5** The desk keeps working with no connection: entries are stored locally, queued, shown as "not yet synced", and sent automatically on reconnect. Each queued entry has an idempotency key so retries never double-apply.
- **G6** If two desks enter conflicting results for one match, the later one is flagged for the organiser, not silently applied.

### H. Standings

- **H1** Pool standings compute from finished matches using the configured points and tiebreaker order. Default order **[CONFIRM]**: points, head-to-head points, head-to-head goal difference, overall goal difference, goals scored, then manual decision.
- **H2** If teams are still tied after all rules, the organiser is prompted to resolve the tie, and the decision is logged.
- **H3** Standings are computed by the pure engine package, with no database access, and are exhaustively unit-tested.

### I. Match changes, notices, bulk tool

- **I1** I can reschedule (new time/pitch), postpone (no new time yet), or cancel a match. Each is an explicit status.
- **I2** Changing a match drafts a notice (editable text). I can send or skip it. Default is send during live days.
- **I3** Match notices appear on the match and on the pages of the teams involved. A tournament-wide notice appears as a banner on every public page.
- **I4** The public site shows the old time struck through, the new time, and when it changed.
- **I5** Cancelling a match requires choosing an outcome rule (e.g. replay, advance a seed, forfeit score) **[CONFIRM]**. The system never leaves a bracket silently blocked.
- **I6** Bulk operations: shift a time range by N minutes; move all of one pitch's matches to another pitch; cancel or postpone a selection.
- **I7** Every bulk operation shows a preview (matches affected, new times, conflicts created) before applying.
- **I8** A bulk operation produces one combined notice and is logged and reversible as a single unit.
- **I9** Bulk operations skip or warn on matches in progress or finished.

### J. Public site

- **J1** Public pages: tournament home, age group, pool, bracket, fixtures by day and pitch, and a team page. No login.
- **J2** Each team, pool and bracket has a stable, shareable URL whose link preview (title, description, image) works in WhatsApp.
- **J3** A team page shows that team's next match first, then its pool fixtures, results, standings position, and bracket path including placeholders.
- **J4** "My team" can be saved on the device, with no account.
- **J5** Every page shows a "last updated" time and any active notices.
- **J6** Standings are hidden for age groups where B4 is off; scores are still shown.
- **J7** Public pages are served as pre-rendered HTML through a CDN, with short cache lifetimes, and are refreshed when the organiser saves a change.
- **J8** Each change publishes a snapshot of public data to object storage. If the application or database is unavailable, the public site continues to serve the last snapshot, with the correct "last updated" time.
- **J9** Pages re-check for updates every 30 to 60 seconds, without websockets.

### K. Export and fallback

- **K1** I can export schedule, results, and standings per age group as CSV and printable PDF/HTML.
- **K2** I can export a full tournament backup, and restore it into an empty tournament.

### L. Audit

- **L1** Draw changes, score entries and corrections, match status changes, bulk operations, and notices are logged with user, time, before and after values.
- **L2** The organiser can view the log filtered by match or team.

## 5. Non-functional requirements

Numbers are starting targets to be validated in the reliability rehearsal.

| ID | Requirement |
|---|---|
| N1 | Public page loads under 2 seconds on a throttled mobile connection (approx. 3G Fast), with under 150 KB of JavaScript on first load **[target]** |
| N2 | Public pages work with JavaScript disabled for core content (fixtures, results) |
| N3 | Public site stays readable if the app or database is down (snapshot fallback) |
| N4 | Rehearsal load: 190 matches, ~64 teams, 500 concurrent public viewers, desk entering 1 score every 10 seconds, no errors **[target]** |
| N5 | Desk data is never lost on disconnect: queued entries survive a page reload |
| N6 | Saving a score updates the public pages within 60 seconds under normal conditions |
| N7 | Standings and bracket results match the organiser's reference for all four age groups (see section 7) |
| N8 | Every state-changing action is audit-logged |
| N9 | Mobile-first layout, usable one-handed at 360 px width, touch targets at least 44 px |
| N10 | Accessible: keyboard operable organiser screens, sufficient contrast on public pages |
| N11 | Personal data limited to adults' contact details; stored encrypted at rest and in transit; retained only as long as the organiser needs it **[CONFIRM against NZ Privacy Act 2020]** |
| N12 | Daily automated database backups; restore tested before the first live event |
| N13 | Hosting region near New Zealand (e.g. Sydney) where available **[CONFIRM provider]** |

## 6. Architecture constraints

- One deployable web application (Next.js), no separate API.
- Server actions and route handlers are thin: authorise, call a service, return.
- Business logic lives in framework-agnostic service modules; rules live in `packages/engine` (pure TypeScript, no I/O).
- PostgreSQL with Prisma. Scheduling, fixtures, and results are separate domain concepts.
- Teams belong to a club entity; tournaments belong to an organiser.
- Rules marked **[CONFIRM]** are configuration, never constants in code.

## 7. Acceptance: shadow run

1. **Correctness gate:** import the Elite Cup draw; standings and bracket outcomes match the organiser's reference across all four age groups for every replayed result. Each difference is recorded as engine bug or rule difference.
2. **Speed:** timed tasks (build one age group's schedule, shift a pitch by 45 minutes, correct a wrong score) compared against a Cup Manager baseline.
3. **Findability:** most test parents find their team's next match in under 10 seconds on a phone over mobile data.
4. **Reliability:** rehearsal per N4, including a dropped desk connection and an application outage.
5. **Sign-off:** organiser agrees after several days of matching output.

## 8. Open items for the organiser

Tiebreaker order; points system; pool-to-bracket seeding; consolation path details; forfeit score; cancelled knockout outcome; whether standings are public for U9 to U12; how the draw and seeds are produced today; how clubs with several teams are handled; data sharing and checker.

## 9. Deferred

Online registration (club admin and coach paths, open or invite code, manual or auto-accept with waitlist), pitch-side score entry, per-club invitations, notifications, payments, auto-scheduler, club accounts and player records, leagues, discovery.
