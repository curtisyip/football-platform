# Golden files: standings (H1, N7)

Each file replays one age group's pool results and states the expected tables. The
runner is `../golden.test.ts`.

**Provisional.** These use invented teams and results until the organiser's Elite Cup
reference arrives (decision 0006). Replace them with files built from the real draw and
results: the expected tables then come from the organiser's own sheets, not from this
engine.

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
