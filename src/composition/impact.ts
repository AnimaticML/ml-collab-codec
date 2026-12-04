import { staleAction } from "../core/action-guards.ts";
import { applyChanges } from "../core/apply.ts";
import { canonicalJson } from "../core/change-codec.ts";
import type { Table } from "../core/table.ts";
import type { SemanticPlan } from "./actions.ts";
import { CompositionIndex } from "./indexed.ts";
import { fail } from "./native.ts";
import type { CompositionOptions } from "./project.ts";

/** Preview one staged definition edit without publishing it. */
export function previewCompositionImpact(
  base: Table,
  definition: string,
  plan: SemanticPlan,
  options: CompositionOptions = {},
): readonly { readonly occurrence: string; readonly changed: boolean }[] {
  if (base.get(definition)?.tag !== "compositionDefinition") fail(definition, "unknown definition");
  if (staleAction(base, plan.guards, plan.policy)) fail(plan.policy, "stale action reads");
  const candidate = applyChanges(
    base,
    plan.effects.map(({ change }) => change),
  );
  const index = new CompositionIndex(options);
  return [...base.values()]
    .filter((row) => row.tag === "compositionOccurrence" && row.props["definition"] === definition)
    .map(({ id }) => ({
      occurrence: id,
      changed:
        canonicalJson(index.project(base, id)) !== canonicalJson(index.project(candidate, id)),
    }))
    .sort((a, b) => (a.occurrence < b.occurrence ? -1 : a.occurrence > b.occurrence ? 1 : 0));
}
