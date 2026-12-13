# 0001: Stack and scope decisions

Status: accepted (planning stage). Date: 13 December 2026.

## Decisions

1. **NestJS backend and React frontend, TypeScript throughout.** Chosen over a lean single Next.js app and over Kotlin or Go. Reason: it matches the stack used at the author's current company, so the project doubles as practice on it.
2. **Public pages are rendered by the API as HTML**, with snapshots published to object storage behind a CDN. *(Amended: CDN serve-stale first, snapshots only as the fallback; see the trimming amendment.)* Reason: a client-rendered SPA fails the WhatsApp link-preview and weak-signal requirements, and a snapshot keeps the public site alive if the API or database fails.
3. **Shared pure engine package** used by both apps. Reason: instant conflict warnings, and previews in the browser *(offline desk behaviour was later deferred)*, with the server as the authority.
4. **MVP format is exactly 16 teams in 4 pools of 4 per age group.** Structure is data; other formats become new generators later.
5. **CSV import is deferred** to after export and backup, built against the organiser's real sample data. Phase 1 uses manual entry and a dev seed script.
6. **Deferred infrastructure:** SQS, worker, Redis, Cognito, Terraform, ECS. Reason: no requirement needs them in the MVP, and cost and setup are high for a free tool.

## Costs accepted

- Two apps mean more glue (auth, deployment, shared schemas; CORS avoided by serving both from one origin).
- A separate server-rendering path for public pages must be built in the API.
- Phase sizes are estimates; scheduling and the bulk tool are the likeliest overruns.

## Revisit when

A spike in Phase 0 fails; the organiser's real format differs from section 7 of the brief; or a second tournament format is needed.

## Amendment: offline desk deferred

Decision: no offline queue in the MVP. Reason: the Elite Cup venue has good mobile coverage, and the queue (local storage, sync, conflict handling) is costly to build and test.

Kept instead: save state (saved or failed), automatic and manual retry, idempotent saves, a printed match sheet as the fallback, and snapshot fallback for the public site.

Revisit when: the organiser reports unreliable signal at the desk, or the shadow run shows lost time on connection drops. Idempotent saves mean adding the queue later is not a rewrite.

## Amendment: MVP trimmed to two milestones

Decision: remove or simplify everything the app can work without, and split the MVP into **Milestone 1 (shadow-ready)** and **Milestone 2 (live-ready)**.

Reasons: the Elite Cup draw has already happened, so the seeded draw, scheduling, notices and bulk tools are not needed for the correctness gate. The riskiest logic (standings and brackets) should be tested against real data first.

Removed or simplified:
- Magic-link login replaced by email and password, accounts created by hand, so no outbound email in the MVP.
- CSV import UI replaced by a one-off load script.
- Club merge, "my team" shortcut, drag-and-drop scheduling, kick-off window warning, audit log viewer, generated PDF and app-level restore deferred.
- Bulk tool limited to shift and move-pitch, with reversal by the opposite operation; no revert-as-a-unit.
- Cancelled-match outcome engine replaced by manual forfeit or slot handling.
- Conflicting multi-desk entries deferred (one desk).
- Polling replaced by a "last updated" time and refresh control.
- Snapshot publishing replaced by CDN serve-stale on origin error, to be verified in the Phase 0 spike (snapshots remain the fallback).
- Generated API client replaced by shared Zod schemas.

Revisit when: another organiser needs to load their own teams (import UI), online registration starts (magic link, emails), the shadow run shows a need for any deferred item, or the CDN spike fails.

## Amendment: clarifications after the first-session review

- **Desk accounts (A2)** move to Milestone 1. Accounts are created by hand; in the shadow run the developer or organiser enters replayed scores.
- **Reschedule** is a new placement plus a match change record, not a status. Statuses are scheduled, in progress, finished, not played, and (Milestone 2) postponed and cancelled.
- **C4 (edit a team after the draw)** and **J9 (last-updated and refresh)** are Milestone 1.
- **Audit entries** are written from Phase 1 onward, not Phase 2.
- **Settings scope:** all rule settings are tournament-level, including forfeit score and the seeding map; only standings visibility is per age group.
- **Data load script (C7)** locks the draw so the generator creates fixtures, then matches the organiser's schedule and results to them and reports mismatches.
- **Sessions and CORS:** httpOnly same-site cookie sessions, with the organiser app and API on the same origin, so no CORS and no tokens in browser JavaScript.
- **Three-way ties:** head-to-head uses only the tied teams and is reapplied to the teams still tied (default, **[CONFIRM]** with the organiser).
- **Stale text:** `product-brief.md` in the repo should be the milestone version; N3 now names CDN serve-stale as primary.

## Amendment: link-preview cards are best effort

Decision: a working link-preview card (title, description and image shown in WhatsApp or other apps) is no longer an MVP requirement. Pages keep their Open Graph tags and default image, which already exist and are covered by tests, but no spike, rehearsal or acceptance test checks a real preview card. Stable, shareable URLs (J2) remain required.

Reason: a link works whether or not a card appears, so a missing card does not stop a parent reaching their team's page. Verifying cards needs a public URL, which would pull hosting forward for a nice-to-have.

Effect on decision 2: server rendering still stands on the weak-signal and no-JavaScript requirements (N1, N2) and on the CDN fallback (J8).

Revisit when: the site is public and organisers or parents ask for cards, or cards turn out not to appear.
