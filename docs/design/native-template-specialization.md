# Report drafts and reusable residual templates

The report fixture exercises two operations through the built Codec public API.
A Codec transaction fills the title on one occurrence. Saving and reopening the
document preserves that answer, the missing date, the original definition, and
the unanswered title and date on the other occurrence. This uses the normal
document and occurrence format.

The host then derives a standalone report definition from publication 1. It fixes
`layout` to `detailed` and `unitSystem` to `metric`. In the fixture the host
writes each decision as a matching `const` and `default`, then removes only the
bindings guarded by other choices. A default supplies the value when omitted.
The const makes a conflicting answer invalid. The projection still has the
common report and heading IDs and selects the same `detail-block` ID. The host
can omit the two fixed inputs from its editor. Title and date are required
answers. The remaining unit accepts `m` or `km` and defaults to `m`.

Reopening the residual definition and creating two occurrences demonstrates
independent titles, dates and units. Invalid unit, layout and date values are
reported at the corresponding paths. Applying the two compatible decisions in
either order produces the same residual definition as applying them together.
For this fixture, equality means matching definition and field IDs, contracts,
defaults, guards, fragment IDs and projected outputs for the same occurrence
inputs. This comparison does not make claims about arbitrary specializations
whose decisions depend on one another.

The saved artifact carries a complete definition and the schema pin. Reopening
it after publication 2 still uses the saved publication 1 basis. This fixture
keeps each residual in an independent document. Neither the local definition ID
nor its version identifies a derivation for sharing alongside other residuals
in one catalog.

Codec already round-trips the stored fragments, contracts, defaults and
occurrence answers, and validates the residual through its ordinary composition
APIs. The host can decide which supported inputs are safe to specialize, build
the residual, and choose an identity when publishing it. The fixture does not
require new syntax. For review, two gaps remain. A general editor cannot
distinguish an authored const from an applied decision in today's document, and
the source format carries no lineage for a derivation. Hosts that require an
auditable catalog need to carry the source identity, version and applied
decisions in trusted catalog metadata until there is an agreed shared
representation. This fixture does not propose an API for general derivation.

Run `bun run build` followed by
`node tests/fixtures/native-template-specialization.mjs`. The fixture also
runs through `tests/acceptance/native-templates.test.ts`.

## Provenance on handoff

The fixture compares two residuals derived from publication 1 of
`example.catalog/reports` while publication 2 is also available. The two
residuals carry different catalog entry IDs. Both continue to project from
their saved definitions. The source identity is a stable catalog identifier,
independent of the local definition ID. The exact source version and applied
path/value pairs explain the locked inputs. The derived entry ID identifies
one sibling even when its local definition ID matches the other's.

A host catalog can attach this information when it controls publication and
opening. The fixture keys that lookup by the digest of the exact saved file.
A recipient outside that catalog can get the same explanation if the sender
includes a small descriptor alongside the residual. The fixture binds this
descriptor to the residual bytes, rejects a sibling's descriptor for the
wrong file, and confirms that the decisions match the executable constraints.
A digest checks which file the descriptor refers to. Reliable source
attribution still depends on how the recipient acquired the descriptor.

Keep provenance in host-owned metadata for catalog use. For direct handoff,
use a host-owned sidecar or package manifest associated with the same bytes.
The residual remains a normal Codec document. An older file or a residual
with only its document bytes can still be opened and validated. The editor
can show the effective constraints and missing inputs without claiming how
they originated. The fixture includes an authored const, an overridable unit
default, and two required unanswered fields. It changes no shared Codec
source format.
