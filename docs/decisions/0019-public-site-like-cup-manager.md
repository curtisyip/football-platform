# 0019: A public site like the Cup Manager event sites

Date: 2026-12-23. Status: accepted (the owner's choice).

## Context

The owner wants the public site to be as close as possible to the event sites built on Cup Manager, such as Cambridge Cup and Auckland Champions Cup. The owner chose:

- colour options;
- four features that CLAUDE.md listed as do-not-build: club logos, "follow my teams", live auto-refresh, and player statistics with awards.

What those sites show (seen on 23 December 2026):

- **Results home:** a photo banner with a big title, a search box and links for categories, games and venues. Below it are counters (teams, games, categories), a "104 of 110 games finished" bar split by day, and the latest results as match cards.
- **Match card:** two dark team rows, each with a logo and the team name, and the score at the right, highlighted for the winner. A tag shows the kick-off time, with a "Penalties" tag beside it when one applies. Below sit the category, the stage and group, and the pitch.
- **Games page:** a dense table (match number, time, pitch, category, stage, group, home, score, away) with filters for day, category, venue and stage.
- **Category page:** a banner, then "N of N games finished", group tables (W T L, goals, +/-, points highlighted) with the sort order written underneath, the group's matches as cards, and links to the next stages.
- **Match page:** both teams with logos, a big score, the time, date and status, the pitch, previous and next match, and goal scorers.
- **Team page:** the logo, W/T/L, a form guide, awards, and player statistics.

## Decision

1. **Same layouts, not the same brand.** We copy the structure and components listed above. We never use Cup Manager's name, logos, fonts or images.
2. **Colour themes.** The organiser picks one of a few preset themes per tournament in the app. The default is the current green. Every preset is checked for text contrast (WCAG AA). There is no free colour picker, because a bad choice would make scores unreadable.
3. **Club logos.** The organiser pastes an image link (https) for a club. Nothing is uploaded or stored by us, so the do-not-build rule on file uploads stands. Logos are shown at a small size, loaded lazily and without a referrer. A club without a logo gets a badge with its initials. The links are set on the organiser app's "Club logos" page (`PUT /api/clubs/:id/logo`). Each change is audited once for each tournament the club has teams in, so those public sites refresh.
4. **Follow my teams.** A star on each team's page and match cards saves the team in the browser's local storage. Followed teams are highlighted, and listed at the top of the home and games pages. There are no accounts and nothing reaches the server. Without JavaScript the pages work as before (N2).
5. **Live auto-refresh** (J9, previously deferred). While a page is open and visible, a small script asks for the tournament's last change every 30 seconds. That answer is tiny and cached by the CDN for 15 seconds. When it differs, the script fetches the page again and replaces its main content, keeping the scroll position. It stops when the tab is hidden. Without JavaScript the "Refresh" link stays.
6. **Goal scorers and statistics.**
   - After a result is saved, the desk may record who scored each goal: a player from the squad, an own goal, or "unknown". It is optional, and a match's scorers can never number more than its goals. Scorers are saved as a whole for the match (`PUT /api/tournaments/:id/fixtures/:fixtureId/goals`) and audited. Clearing a result removes its scorers. A correction that leaves a side with fewer goals than scorers, or with different teams, clears that side's scorers, and the result's audit entry records `scorersCleared`.
   - The public site then shows the scorers on the match page, each team's scorers on its page, and a statistics page per tournament: top scorers per age group, team goals for and against, and awards.
   - **Awards** are computed, never typed: the placings of each knockout (gold, silver, bronze), group winners, most goals, fewest conceded, and the top scorer.
   - **Privacy (rule 11, as changed):** showing a child's name next to their goals is new public data. Each tournament has a "show goal scorers publicly" setting, **off by default [CONFIRM]**. When it is off, scorers are kept for the organiser only and the public sees team statistics alone. The Privacy Act review must cover this before real data is loaded.

## Not built

- Uploading logos or any other files.
- Accounts for parents, and following teams across devices.
- Websockets, push messages, or anything sent to parents.
- Cards, assists, minutes and other per-player events beyond goals.
- Supporter "pep talk" buttons, sponsors, a countdown and venue maps.
