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
- League/season management, discovery and matchmaking.

## 7. Reference tournament format

Per age group (U9, U10, U11, U12), as understood so far. **[Unverified: confirm with organiser.]**

- 16 teams in 4 pools of 4, presumably single round robin (3 games per team, 24 pool matches).
- Top 2 per pool go to an 8-team **Cup** bracket; bottom 2 go to an 8-team **Plate** bracket.
- Winners advance until a final; losers continue in a consolation path until every team has a final placing.
- Roughly 48 matches per age group, about 190 across four age groups, over 2 to 3 days.

## 8. MVP scope

**Organiser accounts and roles.** Organiser logins, plus a lighter score-entry role for volunteers.

**Team entry (Option A).** The organiser enters teams or imports a CSV (club, team name, age group, contact, optional seed) with validation and a preview step. Entries carry a status (e.g. confirmed, withdrawn) and belong to a club entity, even if that club is only a name on an imported row. No player rosters.

**Seeded draw with manual adjustment.**
- Teams are ranked and placed into pools using pots (seeds 1-4 in pot 1, and so on), with random or snake order within a pot.
- Same-club teams in one pool trigger a warning, not a block.
- Falls back to a random or constrained draw if no seeds exist.
- Every draw change is logged (who, what, when), and the draw can be locked once fixtures are published.

**Automatic fixtures and brackets.** Pool fixtures, empty Cup and Plate bracket structures, and placeholders ("Winner QF1 vs Winner QF2") that resolve automatically as results arrive.

**Standings.** Configurable tiebreaker order (e.g. head-to-head, goal difference, goals scored, then a final rule). Standings display is configurable per age group, because public ranking of the youngest ages may be unwanted. **[Unverified: check NZ Football guidance.]**

**Manual match placement.** Organiser places matches on times and pitches. Live conflict warnings (team double-booked, pitch overlap, insufficient rest gap) that can be overridden. Rest gap is a configurable setting.

**Central score desk.** One desk enters all scores. Match states: scheduled, in progress, finished, not played (forfeit/no-show), and extra time or penalties for knockout games. Corrections recompute standings and downstream placeholders, show what changed before it affects a resolved bracket, and are audit-logged.

**Match changes and notices.**
- Explicit statuses: rescheduled, postponed, cancelled.
- Changing a match drafts a notice the organiser can edit, send or skip, defaulting to on during live days.
- Match-specific notices appear on the affected teams' pages and on the match; tournament-wide notices appear as a banner on every public page.
- Old times are shown struck through with a "changed" marker and timestamp.
- **Bulk tool** with named operations (shift a time range by N minutes, move a pitch's matches to another pitch, cancel or postpone a selection), a preview of changes and conflicts, one combined notice, undo as a single unit, and protection for matches in progress or finished.
- Downstream flags where a shifted pool match now finishes after a dependent playoff starts.

**Public site.**
- Mobile-first, light pages that work on weak signal.
- Pools, fixtures with times and pitches, results, standings (where enabled) and brackets.
- A stable, shareable URL per team, pool and bracket that previews well in WhatsApp.
- "My team" shortcut stored on the device, with no parent accounts.
- "Last updated" stamp and visible change markers.

**Reliability and fallback.** Export of schedule, results and standings (paper/spreadsheet backup), a second person able to enter scores, and a documented plan for the desk losing connectivity.

## 9. Deferred (not in MVP)

- Club accounts, club-owned player lists, and age/ID verification.
- Online registration (phase two): clubs register via club admin and/or individual coach, access open or invite-only (shared code first), approval manual or auto-accept until the cap with a waitlist, per tournament.
- Online payment (manual paid/unpaid flag first).
- Pitch-side volunteer score entry.
- Push, SMS or email notifications to parents.
- Auto-scheduler.
- Player stats, profiles, cross-tournament history.
- League and season management; discovery and matchmaking.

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
