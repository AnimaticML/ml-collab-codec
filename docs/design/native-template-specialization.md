# Partial template filling and reusable specialization

An occurrence may retain accepted answers while some required inputs are
unanswered. Saving and reopening keeps the occurrence's answers, unresolved
paths, source definition and other occurrences unchanged. Once a discriminator
selects a supported branch, a missing declared field in that branch is a
draft state. Invalid supplied values are diagnosed.

A specialized definition is a separately reusable document. It fixes
selected decisions while retaining unresolved inputs, their validation and
the identities of surviving fragments. An ordinary default remains
overridable. A fixed answer rejects conflicting values. Reopening uses the
saved publication, even when the source catalog offers a newer one.

## Report example

Take a report with summary and detailed layouts, imperial and metric units,
and required title and date. Derive the detailed metric report, keeping the
report and heading identities and the detailed fragment. Its metric unit
defaults to m and permits km. Create two independent occurrences with
different titles, dates and units. Applying those independent decisions in
either order yields the same residual contract and projected content.
Incompatible decisions and malformed answers diagnose the affected paths.
An arbitrary dependency between choices does not imply order independence.

## Provenance on handoff

Separate a stable catalog source identity and version from the local definition
ID, the derived entry identity and the applied path/value decisions. Distinguish
a choice fixed by specialization, an authored constant and an overridable
default. Sibling derivations can share a local definition ID without sharing
a catalog entry.

Keep provenance in host-owned catalog metadata. A direct handoff may carry a
host-owned sidecar or manifest bound to the exact saved document bytes. Verify
that any supplied descriptor refers to those bytes and agrees with the
executable constraints. Source attribution depends on the trusted delivery of
the descriptor. Independently reopen and validate residual documents without
a catalog. A missing descriptor leaves constraints visible without attributing
their origin. The document remains a normal Codec document.

See [native templates](../native-templates.md) and
[acceptance](../acceptance.md#persistent-composition).
