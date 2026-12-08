import type { JsonObject, JsonValue } from "./types.ts";
import { isJsonArray, isJsonObject } from "./types.ts";

function discriminator(branch: JsonValue): { key: string; value: string } | undefined {
  if (!isJsonObject(branch) || Object.keys(branch).length !== 1) return undefined;
  const properties = branch["properties"];
  if (!isJsonObject(properties)) return undefined;
  const [key, next] = Object.keys(properties);
  if (key === undefined || next !== undefined) return undefined;
  const rule = properties[key];
  if (!isJsonObject(rule) || Object.keys(rule).length !== 1) return undefined;
  return typeof rule["const"] === "string" ? { key, value: rule["const"] } : undefined;
}

/** A closed object whose branches narrow one shared, required string field. */
export function sharedDiscriminatorBranches(schema: JsonObject): readonly JsonObject[] | undefined {
  const properties = schema["properties"];
  const required = schema["required"];
  const variants = schema["oneOf"];
  if (
    schema["type"] !== "object" ||
    schema["additionalProperties"] !== false ||
    "anyOf" in schema ||
    "const" in schema ||
    "enum" in schema ||
    !isJsonObject(properties) ||
    !isJsonArray(required) ||
    !isJsonArray(variants) ||
    variants.length === 0
  )
    return undefined;

  const first = discriminator(variants[0] ?? null);
  if (first === undefined || !required.includes(first.key)) return undefined;
  const field = Object.hasOwn(properties, first.key) ? properties[first.key] : undefined;
  if (
    !isJsonObject(field) ||
    field["type"] !== "string" ||
    ["$ref", "const", "enum", "oneOf", "anyOf"].some((key) => key in field)
  )
    return undefined;

  const branches: JsonObject[] = [];
  const values = new Set<string>();
  for (const variant of variants) {
    const rule = discriminator(variant);
    if (rule === undefined || rule.key !== first.key || values.has(rule.value)) return undefined;
    values.add(rule.value);
    branches.push({
      type: "object",
      additionalProperties: false,
      required,
      properties: { ...properties, [rule.key]: { ...field, const: rule.value } },
    });
  }
  return branches;
}
