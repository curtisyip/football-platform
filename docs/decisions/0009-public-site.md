# 0009: Public site (Phase 6)

Status: accepted for the local build. Date: 18 December 2026. The hosting spike (decision 0002) follows; this record is revisited with its results.

## Context

Phase 6 builds the public pages (J1 to J3, J5 to J9). CLAUDE.md puts the hosting spike first. **The organiser chose to build the pages locally first and run the spike afterwards** (18 December 2026), because the spike needs accounts, billing and a domain. The pages already use the cache policy the spike will test (decision 0003), and if serve-stale fails on the chosen host the fallback (rendered snapshots in object storage, J8) reuses the same renderers, so building them first loses nothing. No public deployment happens before the spike.

## Decisions

### 1. URLs (J2)

Pages live outside `/api`, under `/t/`:

| Page | Path |
|---|---|
| Tournament home | `/t/{tournament}` |
| All matches | `/t/{tournament}/fixtures` |
| Age group | `/t/{tournament}/a/{age group}` |
| Pool | `/t/{tournament}/a/{age group}/pool/{pool}` |
| Cup, Plate | `/t/{tournament}/a/{age group}/cup`, `/plate` |
| Team | `/t/{tournament}/team/{team}` |

Paths use ids, which never change, so a link pinned in WhatsApp survives renames. Readable slugs can be added later as an extra, ignored path segment. A malformed or unknown id is a 404.

The organiser app's static build uses `/assets/`, so the API's public images move to `/static/`: both are served from one origin.

### 2. What a page shows

- **Tournament home:** dates, age groups, and every team by age group, so a parent finds their team in two taps.
- **Age group:** pools (tables or team lists), links to the Cup and Plate, final placings once known.
- **Pool, Cup, Plate:** as on the organiser's screens, with placeholders in words ("Winner Cup QF1") until a side is known.
- **Team (J3):** next match first; then its pool matches; its pool position when standings are public; then its Cup or Plate matches, or before the pools end, where each pool position leads ("Finish 1st in Pool B: Cup QF3 v 2nd in Pool A").
- **Standings visibility (J6):** where the age group keeps standings private, no table or position appears anywhere; scores still do.
- **Names only:** no contact details ever reach a public page (N11); a test checks every seeded contact is absent.
- **Last updated (J5, J9):** the time of the tournament's newest audit entry, in the tournament's time zone, with a Refresh link. Every state change is audited, so this is exactly when the data last changed.
- **Notices (J5)** are milestone 2; the frame has room for them.

### 3. All matches page

Grouped by age group, pool and bracket for now, with "Times and pitches have not been published yet." It groups by day and pitch once matches have times and pitches (data load in Phase 7, scheduling in Phase 9).

### 4. Not indexed

Every page carries `noindex`. The pages are for people with the link (youth players' teams); discovery is out of scope.

### 5. Resilience (J7, J8)

Pages use the Phase 0 headers: browsers revalidate each time; the CDN keeps 30 s, may serve stale for 30 s while refreshing, and up to a day on origin error. A database failure is an uncached 503, which tells the CDN to serve its last copy. No JavaScript, inline CSS, one request per page (N1, N2). The team page is checked to stay under 20 KB.

## Revisit when

- The hosting spike runs (decision 0002): confirm serve-stale with the app and the database down, on the chosen host.
- Matches get times and pitches: the next-match card and the all-matches page show them.
