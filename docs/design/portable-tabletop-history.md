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
