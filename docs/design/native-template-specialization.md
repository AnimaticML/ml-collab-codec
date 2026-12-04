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
