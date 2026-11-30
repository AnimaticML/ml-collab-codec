# Agent instructions

## Shared agent workflow

Work directly on `main` using trunk-based development. Do not create task branches or use pull requests as the delivery path. Preserve unrelated work. Synchronize with `origin/main`, validate the integrated changes with the applicable repository checks, commit and push directly to `origin/main` without force. If the remote advances, reconcile, rerun affected checks and retry. Verify the commit is reachable from remote `main`. Respect branch protection and report any exact publication blocker and unpublished commit.

### Developer

Implement the assignment given directly by the owner or in GitHub Issues. Read the current issue body, linked requirements and any blockers before starting issue work. Continue into subsequent ready tasks only within an explicitly assigned autonomous scope. Observe any applicable acceptance gates. For a bounded assignment, recommend the next task when there is a useful one.

Write the delivery summary for someone who has not followed the task or its implementation. Explain the problem, why it mattered and how it fits into the larger goal when applicable. Describe what changed, the key decisions and their rationale, and any remaining gaps. Give concrete steps to verify the outcome, with the entry point or artifact and expected result. Report which checks actually ran, their results, any unverified boundaries, and the published commit. For issue work, record the outcome and verification evidence in the issue.

### Reviewer

Check the delivered behavior against the assignment, acceptance criteria and relevant contracts. Report what you verified and where evidence is missing. Search existing GitHub Issues before recording actionable findings. Update the matching issue or open a new issue for a bounded outcome.

Write each issue so a developer can pick it up without the review conversation. Explain the current behavior and evidence, why the task matters, the expected outcome and scope, key decisions already made, and any decisions delegated to the implementer. Include concrete acceptance checks with expected results. Link real blockers and explain what they prevent. Record required sequencing in the affected issues or the repository's existing plan when it matters. Avoid ranking independent work by default.

## Deliverable and authority

`SPEC.md` describes the reusable library. Apply its accepted contracts to the current
assignment. All repository-facing prose,
identifiers, diagnostics, tests, and comments should be English; multilingual text
fixtures are intentional.

Authority order: latest explicit owner instruction, the OT revision v3 handoff
(`OT_REVISION_HANDOFF.md`, `OT_REVISION_ACCEPTANCE.md`), `SPEC.md`, acceptance
outcomes, then implementation choices. `REFERENCES.md` records the source handoffs
and their superseded clauses. External libraries are references, not product
requirements. SPEC §18 records the implemented v3 decisions; keep it current.

Revision v3 fixes the collaboration model: one logical authority per document with a
scalar confirmed prefix, paired inclusion transformation, forward rebasing with
private recovery, replica-scoped request identity with stable effect origins, and
self-contained reversible records. Collaborative undo/redo of own groups is required;
it is never an old inverse or a snapshot diff. Keep request identity, causal context,
deterministic insertion ordering, and authoritative admission distinct. Do not add a
vector-clock/multi-writer profile, consensus, or a production deployment system.

The owner accepted the preceding v1 proposal except for preserving optional/null
presence distinctions in agent output. Do not reintroduce tagged presence unions,
tri-state agent values, or lexical-presence operations. Default application-facing
normalization uses one effective value for equivalent optional/default spellings.
Do not accidentally collapse `false`, `0`, or an empty string with null.

Do not depend on access to old chats. Do not require private Docong files, the
AnimaticML fork, a production server, or API keys to make progress on the core.
When an optional reference is unavailable, record that limitation and continue.

## Start an assignment

Inspect current `main` and preserve unrelated changes. Use the existing Bun setup
and lockfile. Identify the affected acceptance IDs and inspect their tests before
changing behavior. Consult `REFERENCES.md` when legacy behavior is relevant.
Resolve delegated technical decisions in the owning specification when they change a
public contract, with short reasons and acceptance examples.

Choose the smallest coherent design that can pass the required rich-text, numeric,
invariant, and hidden-region scenarios. Do not silently replace OT with whole-node
last-writer-wins, locks, CRDTs, or rejection of every stale write. A separately named
optimistic-concurrency mode is permitted, but is not completion of the OT goal.

## Test-driven work loop

For each increment:

- Select a small group of acceptance IDs and write actual failing assertions first.
- Implement the minimum coherent behavior, including error cases and diagnostics.
- Run focused tests, then `bun run check:dev`; inspect failures rather than hiding them.
- Remove superseded code, temporary adapters, unused exports, and dependencies.
- Update the relevant SPEC decision or known limitation when needed, then continue.

Keep passing prior cases. Convert minimized property-test failures to regression
fixtures with a seed and explanation. Expected states come from SPEC, not snapshots
blindly regenerated from the implementation. Never weaken an outcome solely to make
CI green. A genuine ambiguity should be resolved explicitly in SPEC before coding
that behavior; do not manufacture a domain requirement absent from the handoff.

Use real public API integration tests in addition to unit tests. Test imports of the
built package and types. A mock OT engine, hard-coded demo transcript, or broad
conflict fallback does not satisfy the behavioral scenarios.

## Quality baseline

TypeScript with strict checking and Bun as the development/test runner. The clean
core has no filesystem, network, process, DOM, Node, or Bun runtime requirement.
Runtime facilities live in adapters/tooling and are passed in explicitly when needed.

Starting limits, configured in ESLint:

| Area                             | Maximum nonblank, noncomment lines per file |
| -------------------------------- | ------------------------------------------: |
| Production TypeScript            |                                         300 |
| Test, example, and tooling files |                                         450 |

Production/tooling functions start with an 80-line limit. Split by responsibility,
not arbitrary numbered fragments; test `describe` wrappers are exempt from the
function limit. These are engineering defaults chosen for this handoff, not numbers
previously dictated by the owner. Change them only with an explicit narrow reason,
not by disabling the rule globally or minifying code onto fewer lines.

ESLint and TypeScript detect local issues; Knip checks unused files, exports, and
dependencies. Do not mark all source files as entry points, add blanket ignores,
export dead helpers from the public index, or disable a gate to keep dead code.
Knip includes entry-file exports too. Keep public exports intentional and exercised by consumer tests. Any necessary
exception must be local and explained. Static analysis is not proof of reachability
through every plugin path; review registered runtime hooks deliberately.

No `any` as an escape hatch, broad `@ts-ignore`, empty catch blocks, silent recovery,
placeholder returns, speculative generic frameworks, or commented-out alternative
implementations. Do not add wrappers or dependencies before they are used. Prettier
handles layout; avoid style debates and duplicate formatting rules.

`clean` only removes generated outputs. Never clean source fixtures, source documents,
lockfiles, user files, or unrelated working-tree changes. Do not use destructive git
commands as a shortcut to a clean report.

## Acceptance test layout

`ACCEPTANCE.md` lists 60 baseline IDs, the 54 revision families R01–R54, and the
remediation families MR01–MR44 (`ML_COLLAB_REMEDIATION_ACCEPTANCE.md`) plus the
causal own-undo repair families MR45–MR46. Each ID has at
least one real `test("C01 ...", () => { ... })`-style case using its literal ID prefix;
the inventory guard recognizes all three. Keep the IDs. More tests for one ID
are welcome. P06 now requires working collaborative undo.
Use loops/parameterization inside that named case when appropriate. Add new scenarios
to ACCEPTANCE before assigning new baseline IDs.

The completion guard requires literal named cases and rejects `.todo`, `.skip`, and
`.only` in this directory. It is a small inventory check, not a testing framework and
not a proof of meaningful assertions. Do not game it with an empty callback or a
comment containing a fake test declaration. Required provider-baseline tests are
local deterministic tests; optional paid/live calls are a separate suite with
explicit environment-based skips.

Seeded property tests (transform TP1/inversion, diff law) and a simulated
authoritative server with three clients, pending queues, duplicate and reordered
delivery, rejection, undo/redo, and reconnect run with fixed small seeds in normal CI;
`bun run test:property` runs the larger reproducible budget (`PROPERTY_BUDGET`,
`PROPERTY_SEED_START`, `PROPERTY_STEPS`). Keep minimized counterexamples as pinned
regressions with their seed and explanation.

## Library baseline milestones

A. Codec, normalization, schema profile, diagnostics, and local-file round-trip.
B. IDs, addressing, atomic application, identity-aware diff, and value/delta rules.
C. Structural/text OT and its client/server protocol, including rich-text reshaping.
D. Provider schema export/projections and optional live probes.
E. Restricted visibility through homogeneous regions and an authoritative action.
F. Runnable examples, actual runtime/package checks, hardening, and cleanup.
G. OT revision v3 (done; see SPEC §18): reversible records, identity/context/origin
contract, publication boundary, runtime adapters, grouping/coalescing, collaborative
undo/redo, anchors/proposals, checkpoints/host contract, and R01–R54 evidence.
H. Remediation (done; see SPEC §19): standard JSON Schema contract, lossless codec,
identity-aware diff, honest provider exports, snapshot join and session restore, strict
checkpoints, async host, async derived propagation, pair-matrix/generator/simulation/
fault-injection OT evidence, pinned-Git consumption, and executed consumer docs.

Use these milestones to locate the relevant contracts and evidence. The current
assignment determines the work scope.

## Library baseline acceptance

The library baseline includes working source, tests, README/API usage, updated
SPEC decisions, reproducible commands, synthetic fixtures, and runnable headless
examples for rich text, numeric board edits, and a hidden-hand game. No polished UI
is required. A minimal trusted HTML bootstrap is part of the container example, not
a generic renderer framework.

For library baseline acceptance, run `bun run check` from a clean dependency install. Integrate package/runtime checks
into it when implemented. Run the larger property budget separately. Report exact
commands, exit results, scenario coverage, runtime versions, known limitations, and
provider live-probe status. Coverage percentages and fuzz seeds are evidence, not
universal mathematical claims. Keep unavailable live tests visibly skipped.

Before declaring library baseline acceptance, verify there is no baseline TODO/skip/focus,
fake source entry, unused implementation path, no unreviewed suppressions, no missing required demo,
and no dependency on server/history for local file opening. The owner selected
Apache-2.0 and a public GitHub repository; npm publishing (removing `"private": true`)
still needs a separate owner decision. The development remote is
`AnimaticML/ml-collab-codec`. Keep the legacy reference repository read-only.

## Consumer documentation lifecycle

`docs/design/` and `docs/development/` are permanent documentation for
applications developed using this repository's product. Keep them after implementation
or setup; do not treat them as completed-task handoffs. Their quality recipes are
consumer adoption recommendations, not automatic replacements for this repository's
accepted quality and verification policy. See [documentation navigation](docs/README.md).
