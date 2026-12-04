import { setAtPath } from "../core/json-path.ts";
import { canonicalJson } from "../core/change-codec.ts";
import { children } from "../core/table.ts";
import type { Table, TableNode } from "../core/table.ts";
import type { ContentItem, JsonObject, JsonValue } from "../core/types.ts";
import { readFragment } from "./fragments.ts";
import { compileComposition, normalizeValues } from "./inference.ts";
import type { CompositionField } from "./inference.ts";
import { fail, readPath, record, segments, token } from "./native.ts";

export interface ProjectedBinding {
  readonly field: string;
  readonly path: string;
  readonly owner: string;
  /** Whether this field use applies to the resolved variant. */
  readonly active: boolean;
  /** The condition path when its effective value has yet to be supplied. */
  readonly waitingFor?: string;
  readonly value: JsonValue | undefined;
}

export interface CompositionResult {
  readonly id: string;
  readonly definition: string;
  readonly owner: string;
  readonly values: JsonObject;
  readonly bindings: readonly ProjectedBinding[];
  readonly missing: readonly string[];
  readonly content: readonly ContentItem[];
}

function active(field: CompositionField, values: JsonObject): boolean {
  const condition = field.condition;
  if (condition === undefined) return true;
  const actual = readPath(values, condition.path);
  return actual !== undefined && canonicalJson(actual) === canonicalJson(condition.equals);
}

function conditionalUses(
  fields: readonly CompositionField[],
): ReadonlyMap<string, CompositionField[]> {
  const uses = new Map<string, CompositionField[]>();
  for (const field of fields) {
    const existing = uses.get(field.path);
    if (existing === undefined) uses.set(field.path, [field]);
    else existing.push(field);
  }
  for (const [path, members] of uses)
    if (members.some((field) => field.condition === undefined)) uses.delete(path);
  return uses;
}

type ConditionalUse = readonly [path: string, fields: readonly CompositionField[]];

function removeDefaults(values: JsonObject, excluded: readonly ConditionalUse[]): JsonObject {
  for (const [path] of excluded)
    if (readPath(values, path) !== undefined) values = setAtPath(values, segments(path), undefined);
  return values;
}

function resolveDefaults(normalized: JsonObject, generated: readonly ConditionalUse[]): JsonObject {
  let values = normalized;
  let excluded: readonly ConditionalUse[] = [];
  // With acyclic dependencies, each round settles at least one more level of defaults.
  for (let round = 0; round <= generated.length; round++) {
    const next = generated.filter(([, fields]) => !fields.some((field) => active(field, values)));
    if (next.length === excluded.length && next.every((entry, i) => entry === excluded[i]))
      return values;
    excluded = next;
    // Start from the original defaults so a newly active field can recover its value.
    values = removeDefaults(normalized, excluded);
  }

  // Oscillating cycles keep the previous removal-only behavior.
  values = normalized;
  for (;;) {
    const next = removeDefaults(
      values,
      generated.filter(([, fields]) => !fields.some((field) => active(field, values))),
    );
    if (next === values) return values;
    values = next;
  }
}

function projectVariantValues(
  raw: JsonObject,
  normalized: JsonObject,
  uses: ReadonlyMap<string, CompositionField[]>,
  owner: string,
): JsonObject {
  const generated = [...uses].filter(
    ([path]) => readPath(raw, path) == null && readPath(normalized, path) !== undefined,
  );
  const values = resolveDefaults(normalized, generated);
  for (const [path, fields] of uses) {
    if (readPath(raw, path) == null || fields.some((field) => active(field, values))) continue;
    if (
      fields.some(
        (field) =>
          field.condition !== undefined && readPath(values, field.condition.path) !== undefined,
      )
    )
      fail(owner, `value "${path}" is excluded by the selected variant`);
  }
  return values;
}

function resultContent(
  fragment: readonly ContentItem[],
  fields: ReadonlySet<CompositionField>,
  values: JsonObject,
): ContentItem[] {
  return fragment.flatMap((item): ContentItem[] => {
    if (typeof item === "string") return [item];
    const props = { ...item.props };
    let content = resultContent(item.content ?? [], fields, values);
    for (const field of fields) {
      if (item.id === undefined || field.target !== item.id || field.property === undefined)
        continue;
      const value = readPath(values, field.path);
      if (value === undefined) continue;
      if (field.property === "$include") {
        if (value === false) return [];
      } else if (field.property === "$content") {
        content = readFragment(value, field.id);
      } else {
        props[field.property] = value;
      }
    }
    return [{ ...item, props, content }];
  });
}

export interface CompositionOptions {
  /** Trusted exact implementation pins, available only in the host. */
  readonly dependencies?: Readonly<Record<string, string>>;
  /** Host placement and reference-closure validation of complete results. */
  readonly validateResult?: (result: CompositionResult) => string | null;
  /** Optional host check for supplied content while required inputs remain missing. */
  readonly validateDraft?: (result: CompositionResult) => string | null;
}

export function prepareOccurrence(
  occurrence: TableNode,
  definition: TableNode,
  { model, fragment }: ReturnType<typeof compileComposition>,
  options: CompositionOptions,
) {
  if (occurrence.props["version"] !== definition.props["version"])
    fail(occurrence.id, "definition version mismatch");
  for (const [dependency, pin] of Object.entries(record(definition.props["dependencies"]))) {
    if (
      !Object.hasOwn(options.dependencies ?? {}, dependency) ||
      options.dependencies?.[dependency] !== pin
    )
      fail(occurrence.id, `unavailable dependency "${dependency}" at ${canonicalJson(pin)}`);
  }
  const scope = token(occurrence.props["scope"], occurrence.id);
  if (model.scopes.size > 0 && !model.scopes.has(scope))
    fail(occurrence.id, `unknown scope "${scope}"`);
  const fields = model.fields.filter((field) => field.scope === scope);
  const uses = conditionalUses(fields);
  return (owner: TableNode): CompositionResult => {
    const raw = record(owner.props["values"]);
    const values = normalizeValues(model, scope, raw, owner.id, (effective) =>
      projectVariantValues(raw, effective, uses, owner.id),
    );
    const activeFields = new Set(fields.filter((field) => active(field, values)));
    const bindings = fields.map((field): ProjectedBinding => {
      const conditionPath = field.condition?.path;
      const waiting = conditionPath !== undefined && readPath(values, conditionPath) === undefined;
      return {
        field: field.id,
        path: field.path,
        owner: owner.id,
        active: activeFields.has(field),
        ...(waiting ? { waitingFor: conditionPath } : {}),
        value: readPath(values, field.path),
      };
    });
    const required = [...activeFields].flatMap((field) => [
      ...(field.required ? [field.path] : []),
      ...(field.requiredMembers ?? []),
    ]);
    const missing = [
      ...new Set(required.filter((path) => readPath(values, path) === undefined)),
    ].sort();
    const result = {
      id: canonicalJson([occurrence.id, owner.id]),
      definition: definition.id,
      owner: owner.id,
      values,
      bindings,
      missing,
      content: resultContent(fragment, activeFields, values),
    };
    const validate = missing.length === 0 ? options.validateResult : options.validateDraft;
    const diagnostic = validate?.(result);
    if (diagnostic != null) fail(owner.id, diagnostic);
    return result;
  };
}

export function compositionInputContext(table: Table, id: string) {
  const occurrence = table.get(id);
  if (occurrence?.tag !== "compositionOccurrence") fail(id, "unknown occurrence");
  const definitionId = token(occurrence.props["definition"], id);
  const definition = table.get(definitionId);
  if (definition?.tag !== "compositionDefinition") fail(id, "missing definition");
  const repeat = occurrence.props["repeat"];
  if (repeat !== undefined) {
    const path = token(repeat, id);
    // Repeat paths name the owned collection. The ordered child rows are its sole value carrier.
    if (occurrence.props["values"] !== undefined) fail(id, "repeated values belong to item rows");
    segments(path);
  } else if (occurrence.children.length !== 0) fail(id, "item rows require a repeat path");
  return { occurrence, definition, repeated: repeat !== undefined };
}

export function compositionInputs(table: Table, id: string) {
  const { occurrence, definition, repeated } = compositionInputContext(table, id);
  return { occurrence, definition, owners: repeated ? children(table, id) : [occurrence] };
}

/** Rebuild one occurrence directly from persisted definitions, carriers and item rows. */
export function projectComposition(
  table: Table,
  id: string,
  options: CompositionOptions = {},
): readonly CompositionResult[] {
  const { occurrence, definition, owners } = compositionInputs(table, id);
  return owners.map(
    prepareOccurrence(occurrence, definition, compileComposition(table, definition), options),
  );
}
