# Football Tournament Platform: Product Brief (v0.1)

*Working draft from product discovery. Status: for review with the tournament organiser. Facts not yet verified are marked **[Unverified]**.*

## 1. Summary

A modern, web-based tournament management platform for New Zealand youth football, starting with a single real tournament. The first goal is narrow: run (first in shadow, then live) a tournament with no manual workarounds and no failures on the day. The long-term vision is a connected football ecosystem (player identity and history, clubs, leagues, discovery), but the tournament product is the foundation and the entry point.

The project is non-profit and a hobby/learning project for a senior developer. Success is defined as **one real tournament completed successfully on the platform**, not market share or revenue.

## 2. Problem

Running a youth tournament today relies on desktop software and improvised communication.

- Organisers appear to use Cup Manager, which is installed locally, has a dated interface and, as far as we know, is not web-based. **[Unverified: confirm current features, pricing and any online component.]**
- Parents and coaches get fixtures and results through whatever channels the organiser improvises (WhatsApp, email, Facebook, printed sheets).
- Schedule changes on the day (rain, late teams, overruns) are hard to apply and hard to communicate.
- Each tournament is an island, with no shared history across events.

The real competition is also the free workflow: a spreadsheet, a WhatsApp group and a Facebook page. Switching costs are paid in time and risk, not money, so "free and modern" is necessary but not sufficient.

## 3. Target users

| User | Role in MVP | Needs |
|---|---|---|
| Tournament organiser | Primary customer and daily user | Fast setup, correct fixtures and standings, painless mid-event changes |
| Desk volunteer | Score entry | Find match, enter two scores, confirm, in a few taps |
| Parents and coaches | Read-only viewers, no accounts | Find their team's next match quickly, on a phone, on weak signal |
| Clubs and managers | Not in MVP (phase two) | Register teams, later manage players |
| Players | Not in MVP | Later: career history |

The first tournament circuit is the creator's own: the Auckland International Youth Elite Cup (U9 to U12), currently run on Cup Manager.

## 4. Differentiation

**At MVP:** web-based, mobile-first, no install, quick to set up, and fast to adjust during disruption. This is real but copyable.

**Long term:** cross-tournament player identity and history. That differentiator is deferred, not dropped. It only becomes defensible once organisers share one platform and data accumulates, which is why tournaments come first.

## 5. Value proposition (draft)

> A modern, web-based tournament tool that is quick to set up, hard to break on the day, and makes it easy for any parent to find their team's next match.

## 6. Goals and non-goals

**Goals**
- Shadow-run the Auckland International Youth Elite Cup alongside Cup Manager, then run a real tournament on the platform.
- Prove engine correctness against a trusted reference.
- Learn and build a well-engineered system.

**Non-goals for the MVP**
- Revenue, or winning market share.
- Player statistics, player profiles, transfers.
- Online registration, payments, push/SMS notifications.
- An automatic scheduler.
- Season management (carry-over, promotion and relegation), discovery and matchmaking. Leagues as fixtures and tables over weeks are in scope (decision 0012).

## 7. Reference tournament format

Per age group (U9, U10, U11, U12), as understood so far. **[Unverified: confirm with organiser.]**

- 16 teams in 4 pools of 4, presumably single round robin (3 games per team, 24 pool matches).
- Top 2 per pool go to an 8-team **Cup** bracket; bottom 2 go to an 8-team **Plate** bracket.
- Winners advance until a final; losers continue in a consolation path until every team has a final placing.
- Roughly 48 matches per age group, about 190 across four age groups, over 2 to 3 days.

## 8. MVP scope

The MVP is delivered in two milestones. Requirement IDs refer to `requirements.md`.

### Milestone 1: shadow-ready

Enough to replay the Elite Cup and pass the correctness gate.

- **Accounts.** Email and password login for the organiser and desk volunteers, accounts created by hand. No outbound email.
- **Setup and teams.** Tournament, age groups, pitches; manual team entry with club entities and a duplicate-name warning; no player rosters.
- **Pools.** Manual pool placement, or loading an existing draw by script. The Elite Cup draw has already happened.
- **Fixtures and brackets.** Automatic pool fixtures; empty Cup and Plate brackets with placement games; placeholders ("Winner QF1") that resolve as results arrive, including cascading corrections.
- **Standings.** Configurable points and tiebreaker order; standings visibility configurable per age group.
- **Score desk.** One central desk, fast entry, corrections with a change preview, forfeit and extra-time/penalty states, reliable saves (saved or failed, retry, idempotent), and a printed match sheet as the fallback. No offline mode.
- **Public site.** Mobile-first, server-rendered pages for tournament, age group, pool, bracket and fixtures; a stable shareable URL for every team, with best-effort link-preview metadata (a guaranteed WhatsApp preview card is not in the MVP); "last updated" stamp and refresh control; the CDN serves the last cached copy if the application is down.
- **Audit log.** Draw, score and status changes recorded in full.
- **One-off data load.** A script loads the organiser's teams, pools, schedule and results.

### Milestone 2: live-ready

What an organiser needs to run a real event.

- **Seeded draw** with pots, reproducible random order, manual adjustment, and a lock.
- **Manual scheduling** with a slot picker and conflict warnings (team, pitch, rest gap, playoff before feeder).
- **Match changes.** Reschedule, postpone and cancel as explicit statuses; drafted notices on the match, the teams' pages and a tournament banner; a small bulk tool (shift a time range by N minutes, move a pitch's matches) with preview and one combined notice, reversed by the opposite operation. Cancelled knockout matches are handled by a manual forfeit or slot decision, logged.
- **Exports.** CSV and a print-friendly page.
- **Backup.** Automated database backups with a tested restore.
- **Reliability rehearsal** and organiser sign-off.

## 9. Deferred (not in MVP)

Online registration (club admin and coach paths, open or invite code, manual or auto-accept with waitlist) and magic-link login; club accounts, club-owned player lists and age/ID verification; pitch-side score entry; offline desk mode; notifications to parents; online payments; auto-scheduler; CSV import screen; club merge; drag-and-drop scheduling; audit log viewer; generated PDF; outcome-rule engine for cancelled matches; revert-as-a-unit for bulk changes; "my team" shortcut; automatic polling; player stats, profiles and cross-tournament history; season management (carry-over, promotion and relegation; leagues as fixtures and tables over weeks are in scope, decision 0012); discovery and matchmaking.

## 10. Exit criteria for the shadow run

The shadow run is a stepping stone: it validates the engine, not the live parent experience. The platform is ready for a real tournament when all of these are met. Each needs an agreed pass mark.

1. **Correctness (hard gate).** Standings and bracket outcomes match Cup Manager across all four age groups. Differences are investigated and recorded as engine bug or organiser-rule difference, with the organiser's rules as the true reference.
2. **Speed.** The organiser finds the tool as fast as their current workflow, measured on agreed tasks (build one age group's schedule, shift a pitch by 45 minutes, correct a wrong score) against a baseline from Cup Manager.
3. **Parent findability.** Parents find their team's next match in under ten seconds, on a phone over mobile data, with a pass mark (e.g. most testers). Provisional until a live event.
4. **Reliability.** A rehearsal with all ~190 matches loaded, rapid score entry, many concurrent phone viewers, and a deliberately dropped connection.
5. **Organiser sign-off.** The organiser explicitly agrees after seeing matching output over several days.

## 11. Risks and gaps

- **Adoption, not price, is the barrier.** Organisers must switch from something that works.
- **Tournament-day failure** costs trust that is hard to rebuild. Reliability outranks features.
- **Scope creep.** The vision is large and the project could stall at 70%. The MVP is defined by one tournament's lifecycle.
- **Single desk is a single point of failure** (one person, one laptop, one connection).
- **Children's data.** Even in the MVP the audience is U9 to U12. Later phases bring consent, NZ Privacy Act 2020 obligations (safeguards, retention, breach notification), and identity document handling. **[Unverified: confirm specifics before building.]** Preferred approach: keep a "verified" flag, not a document vault.
- **Shadow run cannot test** registration, live parent usage or the notice banner. Their first real test will be a live tournament.
- **Email becomes critical** once registration exists (deliverability and a correctly configured sending domain).
- **Unequal pools** after a post-draw withdrawal break assumptions in standings and bracket structure.
- **Duplicate identities and clubs** (names typed differently, children at multiple clubs) will recur in later phases.
- **Data sharing is not yet agreed.** The organiser is assumed willing, but specifics are unconfirmed.

## 12. Future expansion

Chosen direction after a successful first tournament: **deepen tournaments**. Order is a hypothesis to revisit once real organiser feedback exists.

1. **Online registration** (chosen next step). Club admin and coach paths, access (open or shared invite code), approval (manual or auto-accept with waitlist), registrant status visibility, confirmation emails, post-draw withdrawal handling.
2. **Pitch-side score entry** via a limited volunteer role, removing the single-desk bottleneck.
3. **Per-club invitations**, restoring the "who hasn't responded" view.
4. **Notifications** (careful consent and cost decisions).
5. **Online payments** (heaviest obligations; manual flag may suffice for a long time).
6. **Auto-scheduler**, a good deliberate learning project once real schedules reveal actual rules.

Later horizons: club accounts and player records, then cross-tournament player identity and history (the original differentiator), then league/season management, discovery and matchmaking, and possibly coexistence or integration with NZ Football's official systems **[Unverified: not yet researched]** and international expansion.

## 13. Questions for the organiser

1. What data will you share (draw, schedule, results), when, and who on your side checks my output?
2. Who builds the schedule today, and where do the manual work and frustration sit?
3. What is the tiebreaker order for pool standings, and how are pool finishers seeded into Cup and Plate?
4. Are standings shown publicly for U9 to U12?
5. How are forfeits, cancelled knockout games and post-draw withdrawals handled? When a team pulled out last time, what happened to the pool and how were Cup and Plate filled?
6. Is entry open or by invitation, and how does registration work today?
7. How is the draw done today, and where do the seeds come from?
8. How do you handle clubs with multiple teams in the same age group?

## 14. Assumptions to verify

- Cup Manager's current features, pricing and online component.
- The exact tournament format (pool structure, round robin type, bracket and consolation rules).
- The organiser's willingness and the specifics of data sharing.
- NZ Football guidance on public results and standings at youngest ages.
- NZ Privacy Act 2020 obligations for children's data.
- Whether the Elite Cup is invitational.

## 15. Decision log (settled so far)

- Anchor customer: the tournament organiser.
- Success: one real tournament completed on the platform, via a shadow run first.
- No player stats in the MVP.
- Scheduling: manual placement with conflict warnings; auto-scheduler later.
- Team entry: organiser-entered/CSV first, online registration second.
- Draw: seeded with manual adjustment.
- Public site: pools, fixtures, results, standings and brackets, plus per-team pages (no accounts).
- Score entry: central desk first, pitch-side later.
- Communication: notice board and match-change notices in the MVP; no push/SMS yet.
- Match changes: organiser-driven, with bulk tools.
- Expansion path: deepen tournaments first.
- Stack: TypeScript, NestJS API (renders public pages) and React organiser app, PostgreSQL with Prisma, shared pure rules engine. See `docs/decisions/0001-stack-and-scope.md`.
- MVP format: exactly 16 teams in 4 pools of 4 per age group.
- MVP delivered in two milestones: shadow-ready, then live-ready.
- Login: email and password for the MVP; magic link arrives with online registration.
- Offline desk mode, CSV import screen and the bulk tool's extra operations deferred.
