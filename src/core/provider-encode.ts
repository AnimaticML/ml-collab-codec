import { canonicalJson } from "./change-codec.ts";
import { DiagnosticError, diag } from "./diagnostics.ts";
import { encodeDictionaries } from "./provider-dictionaries.ts";
import { matchesStandardSchema, withDefinitions } from "./schema-standard.ts";
import type { ComponentNode, DocumentModel, JsonObject, JsonValue } from "./types.ts";
import { isJsonArray, isJsonObject } from "./types.ts";
import type { SchemaProfile } from "./schema.ts";
import type { ProviderExport } from "./provider-export.ts";

/**
 * Encode library data in the exact wire shape an export requests (the
 * inverse of `decodeProviderOutput`): for examples, few-shot prompts, and
 * round-trip tests. Unset optional values become `null` where the provider
 * requires every key, and are omitted otherwise.
 */
function resolve(schema: JsonValue | undefined, defs: JsonObject): JsonObject {
  let cursor = isJsonObject(schema) ? schema : {};
  for (let hops = 0; typeof cursor["$ref"] === "string" && hops < 64; hops += 1) {
    const target = defs[cursor["$ref"].replace("#/$defs/", "")];
    cursor = isJsonObject(target) ? target : {};
  }
  return cursor;
}

function allowsNull(schema: JsonObject): boolean {
  const type = schema["type"];
  if (Array.isArray(type) && type.includes("null")) return true;
  const branches = schema["anyOf"];
  return (
    Array.isArray(branches) &&
    branches.some((b: JsonValue) => isJsonObject(b) && b["type"] === "null")
  );
}

function preservesData(input: JsonValue, candidate: JsonValue): boolean {
  if (isJsonArray(input))
    return (
      isJsonArray(candidate) &&
      input.length === candidate.length &&
      input.every((value, i) => candidate[i] !== undefined && preservesData(value, candidate[i]))
    );
  if (isJsonObject(input))
    return (
      isJsonObject(candidate) &&
      Object.entries(input).every(
        ([key, value]) =>
          Object.hasOwn(candidate, key) &&
          candidate[key] !== undefined &&
          preservesData(value, candidate[key]),
      )
    );
  return Object.is(input, candidate);
}

function fillVariant(
  value: JsonValue,
  branches: readonly JsonValue[],
  defs: JsonObject,
  path: string,
): JsonValue {
  const compatible = new Map<string, JsonValue>();
  for (const raw of branches) {
    const branch = resolve(raw, defs);
    if (branch["type"] === "null") continue;
    let projected: JsonValue;
    try {
      projected = fill(value, branch, defs, path);
    } catch (error) {
      if (error instanceof DiagnosticError) continue;
      throw error;
    }
    if (
      preservesData(value, projected) &&
      matchesStandardSchema(withDefinitions(branch, defs), projected)
    )
      compatible.set(canonicalJson(projected), projected);
  }
  if (compatible.size === 1) for (const projected of compatible.values()) return projected;
  throw new DiagnosticError([
    diag(
      "capabilityUnsupported",
      path,
      "provider variant cannot encode the supplied value unambiguously",
    ),
  ]);
}

/** Fill a value for its emitted schema: nested objects get their required-null keys. */
function fill(value: JsonValue, schema: JsonObject, defs: JsonObject, path: string): JsonValue {
  if (!isJsonArray(value) && !isJsonObject(value)) return value;
  const branches = schema["anyOf"];
  if (isJsonArray(branches)) return fillVariant(value, branches, defs, path);
  if (isJsonArray(value))
    return value.map((item, index) =>
      fill(item, resolve(schema["items"], defs), defs, `${path}[${index}]`),
    );
  const properties = isJsonObject(schema["properties"]) ? schema["properties"] : {};
  const out: JsonObject = Object.fromEntries(
    Object.entries(value).map(([key, present]) => {
      const at = `${path}.${key}`;
      const member = Object.hasOwn(properties, key)
        ? properties[key]
        : schema["additionalProperties"];
      if (member === false)
        throw new DiagnosticError([
          diag(
            "capabilityUnsupported",
            at,
            "property cannot be represented by this provider export",
          ),
        ]);
      return [key, fill(present, resolve(member, defs), defs, at)];
    }),
  );
  const required = schema["required"];
  return {
    ...out,
    ...Object.fromEntries(
      isJsonArray(required)
        ? required.flatMap((key) =>
            typeof key === "string" &&
            !Object.hasOwn(value, key) &&
            allowsNull(resolve(properties[key], defs))
              ? [[key, null]]
              : [],
          )
        : [],
    ),
  };
}

function nativeNode(node: ComponentNode, defs: JsonObject, path: string): JsonObject {
  const def = resolve({ $ref: `#/$defs/node_${node.tag}` }, defs);
  const properties = isJsonObject(def["properties"]) ? def["properties"] : {};
  const out: Record<string, JsonValue> = { tag: node.tag };
  if ("id" in properties && node.id !== undefined) out["id"] = node.id;
  out["props"] = fill(node.props, resolve(properties["props"], defs), defs, `${path}.props`);
  if ("content" in properties)
    out["content"] = (node.content ?? []).map((item, index) =>
      typeof item === "string" ? item : nativeNode(item, defs, `${path}.content[${index}]`),
    );
  return out;
}

function rowFor(
  node: ComponentNode,
  ref: string,
  parent: string | null,
  rowSchemas: readonly JsonObject[],
  defs: JsonObject,
  path: string,
): JsonObject {
  const schema =
    rowSchemas.find((row) => {
      const tag = isJsonObject(row["properties"]) ? row["properties"]["tag"] : undefined;
      return isJsonObject(tag) && Array.isArray(tag["enum"]) && tag["enum"][0] === node.tag;
    }) ?? {};
  const properties = isJsonObject(schema["properties"]) ? schema["properties"] : {};
  const row: Record<string, JsonValue> = { ref };
  if (parent !== null) row["parent"] = parent;
  row["tag"] = node.tag;
  if ("id" in properties && node.id !== undefined) row["id"] = node.id;
  row["props"] = fill(node.props, resolve(properties["props"], defs), defs, `${path}.props`);
  return row;
}

function rows(model: DocumentModel, exported: ProviderExport, defs: JsonObject): JsonObject {
  const top = exported.requestSchema["properties"] as JsonObject;
  const items = resolve((top["rows"] as JsonObject)["items"], defs);
  const variants = (
    Array.isArray(items["anyOf"]) ? (items["anyOf"] as readonly JsonValue[]) : [items]
  ).map((v) => resolve(v, defs));
  const out: JsonValue[] = [];
  let next = 0;
  const visit = (node: ComponentNode, ref: string): void => {
    for (const item of node.content ?? []) {
      const child = `r${(next += 1)}`;
      if (typeof item === "string") out.push({ ref: child, parent: ref, text: item });
      else {
        out.push(rowFor(item, child, ref, variants, defs, `$.rows[${out.length}]`));
        visit(item, child);
      }
    }
  };
  visit(model.root, "r0");
  return {
    root: rowFor(model.root, "r0", null, [resolve(top["root"], defs)], defs, "$.root"),
    rows: out,
  };
}

export function encodeProviderOutput(
  exported: ProviderExport,
  data: DocumentModel | JsonObject,
  _profile: SchemaProfile,
): JsonObject {
  const defs = isJsonObject(exported.requestSchema["$defs"]) ? exported.requestSchema["$defs"] : {};
  if (exported.scope === "componentProperties")
    return fill(
      encodeDictionaries(data as JsonObject, exported.dictionaryWire),
      exported.requestSchema,
      defs,
      "$",
    ) as JsonObject;
  const model = data as DocumentModel;
  return exported.route === "nativeTree"
    ? { root: nativeNode(model.root, defs, "$.root") }
    : rows(model, exported, defs);
}
