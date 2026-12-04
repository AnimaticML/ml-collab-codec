import { children } from "../core/table.ts";
import type { JsonObject } from "../core/types.ts";
import type { Table, TableNode } from "../core/table.ts";
import { compileComposition } from "./inference.ts";
import { compositionInputContext, compositionInputs, prepareOccurrence } from "./project.ts";
import type { CompositionOptions, CompositionResult } from "./project.ts";
import { fail } from "./native.ts";

function sameRows(a: readonly TableNode[], b: readonly TableNode[]): boolean {
  return a.length === b.length && a.every((row, i) => row === b[i]);
}

interface PreparedOccurrence {
  readonly compiled: ReturnType<typeof compileComposition>;
  readonly definition: TableNode;
  readonly occurrence: string;
  readonly evaluate: ReturnType<typeof prepareOccurrence>;
  readonly items: WeakMap<TableNode, CompositionResult>;
}

/** Snapshot-to-snapshot memoization over persistent row identities. */
export class CompositionIndex {
  private readonly definitions = new WeakMap<
    TableNode,
    {
      readonly fields: readonly TableNode[];
      readonly compiled: ReturnType<typeof compileComposition>;
    }
  >();
  private readonly results = new WeakMap<
    TableNode,
    {
      readonly compiled: ReturnType<typeof compileComposition>;
      readonly owners: readonly TableNode[];
      readonly result: readonly CompositionResult[];
    }
  >();
  private readonly prepared = new WeakMap<JsonObject, PreparedOccurrence>();
  private inferred = 0;
  private evaluated = 0;

  constructor(private readonly options: CompositionOptions = {}) {}

  get counts(): { readonly inferred: number; readonly evaluated: number } {
    return { inferred: this.inferred, evaluated: this.evaluated };
  }

  project(table: Table, id: string): readonly CompositionResult[] {
    const { occurrence, definition, owners } = compositionInputs(table, id);
    const prepared = this.prepare(table, occurrence, definition);
    const cached = this.results.get(occurrence);
    if (
      cached !== undefined &&
      cached.compiled === prepared.compiled &&
      sameRows(cached.owners, owners)
    )
      return cached.result;
    const result = owners.map((owner) => this.projectOwner(prepared, owner));
    this.results.set(occurrence, { compiled: prepared.compiled, owners, result });
    return result;
  }

  /** Project one item by stable owner ID without walking the repeated collection. */
  projectItem(table: Table, id: string, ownerId: string): CompositionResult {
    const { occurrence, definition, repeated } = compositionInputContext(table, id);
    const owner = table.get(ownerId);
    if (!repeated || owner?.tag !== "compositionItem" || owner.parentId !== occurrence.id)
      fail(ownerId, `item does not belong to repeated occurrence "${id}"`);
    return this.projectOwner(this.prepare(table, occurrence, definition), owner);
  }

  private prepare(table: Table, occurrence: TableNode, definition: TableNode): PreparedOccurrence {
    const fields = children(table, definition.id);
    const old = this.definitions.get(definition);
    const compiled =
      old !== undefined && sameRows(old.fields, fields)
        ? old.compiled
        : this.rebuild(table, definition, fields);
    let prepared = this.prepared.get(occurrence.props);
    if (
      prepared === undefined ||
      prepared.compiled !== compiled ||
      prepared.definition !== definition ||
      prepared.occurrence !== occurrence.id
    ) {
      prepared = {
        compiled,
        definition,
        occurrence: occurrence.id,
        evaluate: prepareOccurrence(occurrence, definition, compiled, this.options),
        items: new WeakMap<TableNode, CompositionResult>(),
      };
      this.prepared.set(occurrence.props, prepared);
    }
    return prepared;
  }

  private projectOwner({ items, evaluate }: PreparedOccurrence, owner: TableNode) {
    const known = items.get(owner);
    if (known !== undefined) return known;
    const projected = evaluate(owner);
    items.set(owner, projected);
    this.evaluated += 1;
    return projected;
  }

  private rebuild(table: Table, definition: TableNode, fields: readonly TableNode[]) {
    const compiled = compileComposition(table, definition);
    this.definitions.set(definition, { compiled, fields });
    this.inferred += 1;
    return compiled;
  }
}
