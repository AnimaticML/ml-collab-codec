import { isSafeKey } from "../core/json-path.ts";
import { standardDiagnostics } from "../core/schema-standard.ts";
import type { JsonObject, JsonValue } from "../core/types.ts";
import { isJsonArray, isJsonObject } from "../core/types.ts";

function required(schema: JsonObject): readonly JsonValue[] {
  const names = schema["required"];
  return isJsonArray(names) ? names : [];
}

function discriminator(branch: JsonObject, key: string): string | undefined {
  const properties = branch["properties"];
  const field = isJsonObject(properties) ? properties[key] : undefined;
  const literal = isJsonObject(field) ? field["const"] : undefined;
  return required(branch).includes(key) && typeof literal === "string" ? literal : undefined;
}

function selectedBranch(branches: readonly JsonValue[], value: JsonObject): number {
  if (branches.length < 2 || !branches.every(isJsonObject)) return -1;
  const first = branches[0];
  if (first === undefined) return -1;
  for (const key of required(first)) {
    if (typeof key !== "string" || typeof value[key] !== "string" || !Object.hasOwn(value, key))
      continue;
    const choices = branches.map((branch) => discriminator(branch, key));
    if (choices.includes(undefined) || new Set(choices).size !== branches.length) continue;
    return choices.indexOf(value[key]);
  }
  return -1;
}

function draftAssertion(
  schema: JsonObject,
  value: JsonObject,
  path: string,
  missing: Set<string>,
): JsonObject {
  const properties = schema["properties"];
  if (isJsonObject(properties)) {
    let projected: Record<string, JsonValue> | undefined;
    for (const [key, assertion] of Object.entries(properties)) {
      const data = Object.hasOwn(value, key) ? value[key] : undefined;
      if (!isJsonObject(assertion) || !isJsonObject(data)) continue;
      const draft = draftAssertion(assertion, data, path === "" ? key : `${path}.${key}`, missing);
      if (draft !== assertion) (projected ??= { ...properties })[key] = draft;
    }
    if (projected !== undefined) schema = { ...schema, properties: projected };
  }

  const variants = schema["oneOf"];
  if (!isJsonArray(variants)) return schema;
  const selected = selectedBranch(variants, value);
  const branch = variants[selected];
  if (!isJsonObject(branch)) return schema;
  const names = required(branch);
  const unanswered = names.filter(
    (key): key is string => typeof key === "string" && !Object.hasOwn(value, key),
  );
  if (unanswered.length === 0) return schema;
  const branchProperties = branch["properties"];
  if (
    !unanswered.every(
      (name) =>
        /^[A-Za-z_][A-Za-z_0-9-]{0,63}$/.test(name) &&
        isSafeKey(name) &&
        ((isJsonObject(properties) && Object.hasOwn(properties, name)) ||
          (isJsonObject(branchProperties) && Object.hasOwn(branchProperties, name))),
    )
  )
    return schema;
  for (const key of unanswered) missing.add(`${path}.${key}`);
  return {
    ...schema,
    oneOf: variants.map((variant, i) =>
      i === selected
        ? {
            ...branch,
            required: names.filter(
              (name) => typeof name !== "string" || !unanswered.includes(name),
            ),
          }
        : variant,
    ),
  };
}

export function draftVariantDiagnostics(
  schema: JsonObject,
  value: JsonObject,
  path: string,
  missing: Set<string>,
) {
  return standardDiagnostics(draftAssertion(schema, value, "", missing), value, path);
}
