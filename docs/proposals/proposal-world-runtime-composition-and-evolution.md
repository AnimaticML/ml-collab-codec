# Document composition and versioned components

Compose independently maintained application declarations into one versioned
profile per document. Schema ownership and storage placement are separate.
For example, a World module owns camera semantics while an audiovisual shot
owns placement and duration. A shared World stores entities and staging.
Each use retains a separate camera identity and independently editable
parameters. Resources, physics and renderer state belong to their applications.

## Composition and authority

- Assemble a deterministic declaration namespace. Reject conflicting names and
  incompatible dependency pins. Record allowed placement and stable identity.
- A subtree belongs to its containing document's authority and history.
  A reference to another document does not grant access or promise a transaction
  across histories.
- Persist enough source and occurrence identity to open a shot and reverse shot
  from the same scene without conflating their independent camera settings.
- Allow validated direct edits alongside guarded domain actions. Admit mandatory
  effects in one atomic transaction and retain authored intent on rejection.
  Undoing one camera edit preserves work on the other camera.

## Versioned use and reopening

Version declarations, host-provided implementations, and resources independently
where their compatibility differs. Persist exact pins needed to interpret the
document. Missing dependencies remain distinguishable from malformed stored
data. Preserve admitted opaque content while denying affected behaviors that
need unavailable implementations. Custom behavior and version migration are
authorized host policy. Codec neither installs executable modules nor fetches
schema definitions from document inputs.

A compatible additive change can be admitted with its instance and dependency
pin in one operation. Keep surviving state, unrelated accepted work and
retention-aware own undo. Reject removal that would leave dependent instances
invalid. External effects need explicit application compensation.

See the [application guide](../composition.md), [document model](../documents.md)
and [hosting contract](../hosting.md).

## Consumer references

| Repository                   | Handoff                                                                                                                                                                    |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AnimaticML/canvas-ir`       | [World document, time and shared execution](https://github.com/AnimaticML/canvas-ir/blob/main/docs/proposal-world-runtime-document-and-execution.md)                       |
| `AnimaticML/canvas-ir`       | [World and motion observation](https://github.com/AnimaticML/canvas-ir/blob/main/docs/proposal-world-runtime-observation.md)                                               |
| `AnimaticML/canvas-ir`       | [Editor Toolkit extraction](https://github.com/AnimaticML/canvas-ir/blob/main/docs/proposal-world-runtime-toolkit.md)                                                      |
| `alexandr-panchenko/video`   | [World representations in ml-animatic](https://github.com/alexandr-panchenko/video/blob/main/docs/architecture/proposal-world-runtime-integration.md)                      |
| `alexandr-panchenko/video`   | [ml-animatic observation](https://github.com/alexandr-panchenko/video/blob/main/ml-animatic/docs/proposal-world-runtime-observation.md)                                    |
| `AnimaticML/ml-collab-codec` | [Document composition and component evolution](https://github.com/AnimaticML/ml-collab-codec/blob/main/docs/proposals/proposal-world-runtime-composition-and-evolution.md) |
| `AnimaticML/ml-collab-shell` | [Format/runtime discovery and access](https://github.com/AnimaticML/ml-collab-shell/blob/main/docs/architecture/proposal-world-runtime-capabilities.md)                    |
