# Golden files: standings (H1, N7)

Each file replays one age group's pool results and states the expected tables. The
runner is `../golden.test.ts`.

- **`elite-2026-*.json`: real.** The 2026 Elite Cup's group results, with the expected
  tables taken from Cup Manager's published tables (decision 0011). They carry
  `"reference": "cup-manager"`, so the comparison leaves out "what separated it", which
  Cup Manager does not publish.
- **`u11-provisional*.json`: invented** (decision 0006), pinned to head-to-head first to
  test that logic.

Format:

- `rules`: `"default"` or a full rule set (points, tiebreakers, reapplyHeadToHead).
- `pools.<name>.teams`: the pool in draw order.
- `pools.<name>.results`: one line per finished match, `Home 2-1 Away`. Matches not yet
  played are simply left out.
- `pools.<name>.decisions` (optional): manual tie decisions, each an ordered list of names.
- `pools.<name>.expected`: one line per team,
  `position name | played won drawn lost | for-against | points | what separated it`.
  A shared position is written `2=`, and an unbroken tie shows `tied`.

## Bracket (E3)

`u11-provisional-bracket.json` takes a pools file (`pools`), adds any tie decisions the
knockout stage needs (`decisions`), and lists every knockout result in the order played:
`Cup QF1: Home 2-1 Away`, with `, aet`, `, 4-3 pens` or `, Away forfeited` when that is
how it ended. Each line names the teams, so the sides the bracket resolved are checked
before the result is applied. `expectedPlacings` lists positions 1 to 16.
