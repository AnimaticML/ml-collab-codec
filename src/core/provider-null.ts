import { canonicalJson } from "./change-codec.ts";
import { sharedDiscriminatorBranches } from "./provider-variants.ts";
import { matchesStandardSchema, withDefinitions } from "./schema-standard.ts";
import type { ComponentNode, JsonObject, JsonValue } from "./types.ts";
import { isJsonArray, isJsonObject } from "./types.ts";
import type { SchemaProfile } from "./schema.ts";

function resolve(contract: JsonValue | undefined, definitions: JsonObject): JsonObject {
  let schema = isJsonObject(contract) ? contract : {};
  const seen = new Set<JsonObject>();
  while (typeof schema["$ref"] === "string" && !seen.has(schema)) {
    seen.add(schema);
    const definition = definitions[schema["$ref"].slice("#/$defs/".length)];
    if (!isJsonObject(definition)) break;
    schema = definition;
  }
  return schema;
}

function decodeVariant(
  value: JsonValue,
  schema: JsonObject,
  branches: readonly JsonValue[],
  definitions: JsonObject,
): JsonValue {
  const contract = withDefinitions(schema, definitions);
  if (matchesStandardSchema(contract, value)) return value;
  const valid = new Map<string, JsonValue>();
  for (const branch of sharedDiscriminatorBranches(schema) ?? branches) {
    const candidate = decodeValue(value, branch, definitions, true);
    if (matchesStandardSchema(contract, candidate)) valid.set(canonicalJson(candidate), candidate);
  }
  if (valid.size === 1) for (const candidate of valid.values()) return candidate;
  return value;
}

function decodeValue(
  value: JsonValue,
  contract: JsonValue | undefined,
  definitions: JsonObject,
  unset = false,
): JsonValue {
  if (!isJsonObject(value) && !isJsonArray(value)) return value;
  const schema = resolve(contract, definitions);
  const branches = schema["oneOf"] ?? schema["anyOf"];
  if (isJsonArray(branches)) return decodeVariant(value, schema, branches, definitions);
  if (isJsonArray(value))
    return value.map((item) => decodeValue(item, schema["items"], definitions, unset));
  const props = schema["properties"];
  if (!isJsonObject(props)) return value;
  const required = schema["required"];
  const out: Record<string, JsonValue> = {};
  for (const [key, item] of Object.entries(value)) {
    const declared = Object.hasOwn(props, key) ? props[key] : undefined;
    if (
      unset &&
      item === null &&
      isJsonObject(declared) &&
      !(isJsonArray(required) && required.includes(key)) &&
      !matchesStandardSchema(withDefinitions(declared, definitions), null)
    )
      continue;
    out[key] = decodeValue(item, declared, definitions, unset);
  }
  return out;
}

/** Provider-required nulls are wire placeholders, including inside opaque native variants. */
export function decodeProviderNulls(
  profile: SchemaProfile,
  tag: string,
  props: JsonObject,
): JsonObject {
  const value = decodeValue(props, profile.standardProps[tag], profile.definitions);
  return isJsonObject(value) ? value : props;
}

export function decodeProviderTreeNulls(
  profile: SchemaProfile,
  node: ComponentNode,
): ComponentNode {
  return {
    ...node,
    props: decodeProviderNulls(profile, node.tag, node.props),
    content:
      node.content?.map((child) =>
        typeof child === "string" ? child : decodeProviderTreeNulls(profile, child),
      ) ?? [],
  };
}
