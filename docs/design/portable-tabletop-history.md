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

## Acceptance

The recipient opens the transferred file without a source-room session.
Replay the initial and later public revisions and continue from one revision
in an independent document. Inspect the entire transfer, including public
history, for private data. Verify source-room state and grants remain
unchanged. The local file needs its declared compatible schema and rule
profile. Invalid replay, wrong pins and a partial participant artifact cannot
enter the complete portable-document path.

## Lantern Table reference format

The Lantern Table reference uses `lantern-table.public-history/1` with
`lantern-table-public@1` and `lantern-turn-order@1`. The format carries
starting and current open documents and ordered public reveals. Export
assigns separate stable reveal IDs in play order. Private-only actions add
no public revision, and internal card IDs have no place in the file.

The host controls export and access and presents the replay or independent
copy. World owns the authored game setup and renderer. See
[restricted collaboration](../collaboration.md#restricted-regions).
