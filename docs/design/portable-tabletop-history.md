# Portable tabletop documents and private matches

A portable World document includes its current open state and the history of
changes to that state. Anyone who receives the file can inspect the data it
contains. Shell decides which local actions to offer, including viewing a past
revision and continuing from it in a copy. Starting a new party on the same
table can use the initial revision; continuing from a later turn uses that
revision. Opening or branching the copy leaves the source document unchanged.

A game with hidden information also needs a live server. The authority stores
the complete live state and delivers permitted events or projections to each
client asynchronously. Each player can receive a different view. Private
hands, unrevealed shuffle state, and private transition data stay with that
authority. Rejoining a running private match uses the server and its current
authorization. The public copy can reproduce only what is in its open
history and cannot reconstruct private game state.

The ordinary download follows Shell's document access and export rules.
Opening a file grants no membership or rights in the source room. An
implementation must export the open projection and its own replayable
history, with the schema and rule pins needed to interpret it. A filtered
current snapshot alone is insufficient. Private participant saves and
authority checkpoints have their own formats and purposes.

The first implementation should demonstrate a direct handoff to a fresh
recipient, replay to the initial revision and to a later public revision,
and an edit continued in an independent copy. Inspect both the payload and
its historical revisions for private data. Also prove that opening the copy
leaves the source match and memberships intact. Product acceptance uses the
real World and Shell room path.

[Decision](https://github.com/AnimaticML/ml-collab-codec/issues/65) ·
[Transfer implementation](https://github.com/AnimaticML/ml-collab-codec/issues/69) ·
[Product integration](https://github.com/AnimaticML/ml-collab-codec/issues/68)

## Lantern Table Codec reference

Run `bun run build` and `node examples/portable-tabletop.mjs`. The example
reads the game from an observer's public view and explicitly selects the
starting table label and lead suit and the sequence of public reveals.
The file contains the starting and current documents and the ordered public
changes that connect them. It uses the example-specific
`lantern-table.public-history/1` envelope with schema `lantern-table-public@1`
and rules `lantern-turn-order@1`. Private-only actions do not create public
revisions. Export assigns new stable reveal IDs based on play order, so
internal card IDs have no place in the file.

The recipient opens the saved file without a session in the source room.
The example checks that two public plays can be replayed from the start,
creates an independent local document from an intermediate position, and
edits that copy. The original source and its participants retain their
state. Wrong pins, a participant snapshot, and a current document that
does not match replay are rejected.

Shell owns who may download the open document and how its file picker
opens a new World copy. World owns the authored game setup and renderer.
This reference checks the Codec boundary for the single game. The actual
Animanta download and import with an independent recipient still depend on
World admission in Shell. This reference does not prescribe a generic
portable format for other games or expose private match continuation.
[Shell World admission](https://github.com/AnimaticML/ml-collab-shell/issues/171)
