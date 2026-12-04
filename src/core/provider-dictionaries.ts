import { DiagnosticError, diag, err, ok } from "./diagnostics.ts";
import type { Result } from "./diagnostics.ts";
import type { JsonObject, JsonValue } from "./types.ts";
import { isJsonArray, isJsonObject } from "./types.ts";

export interface DictionaryWire {
  readonly encoding: "closed" | "entries";
  readonly fields: readonly string[];
}

export function dictionaryContract(props: JsonObject, encoding: DictionaryWire["encoding"]) {
  const properties = props["properties"];
  const fields: string[] = [];
  if (!isJsonObject(properties)) return { props, fields };
  const rewritten = { ...properties };
  for (const [key, contract] of Object.entries(properties)) {
    if (!isJsonObject(contract) || contract["type"] !== "object") continue;
    const extra = contract["additionalProperties"];
    const declared = contract["properties"];
    if (!isJsonObject(extra) || (isJsonObject(declared) && Object.keys(declared).length > 0))
      continue;
    fields.push(key);
    if (encoding === "entries")
      rewritten[key] = {
        type: "array",
        items: {
          type: "object",
          properties: { key: { type: "string" }, value: extra },
          required: ["key", "value"],
          additionalProperties: false,
        },
      };
  }
  return {
    props:
      fields.length > 0 && encoding === "entries" ? { ...props, properties: rewritten } : props,
    fields,
  };
}

export function encodeDictionaries(props: JsonObject, wire?: DictionaryWire): JsonObject {
  if (wire === undefined) return props;
  const out = { ...props };
  for (const field of wire.fields) {
    const map = props[field];
    if (map === undefined || map === null) continue;
    if (!isJsonObject(map) || (wire.encoding === "closed" && Object.keys(map).length > 0))
      throw new DiagnosticError([
        diag(
          "capabilityUnsupported",
          `$.${field}`,
          "dictionary cannot be represented by this provider export",
        ),
      ]);
    if (wire.encoding === "entries")
      out[field] = Object.entries(map).map(([key, value]) => ({ key, value }));
  }
  return out;
}

export function decodeDictionaries(props: JsonObject, wire?: DictionaryWire): Result<JsonObject> {
  if (wire?.encoding !== "entries") return ok(props);
  const out = { ...props };
  for (const field of wire.fields) {
    const entries = props[field];
    if (entries === undefined || entries === null) continue;
    if (!isJsonArray(entries))
      return err([diag("invalidValue", `$.${field}`, "expected dictionary entries")]);
    const map = new Map<string, JsonValue>();
    for (const entry of entries) {
      if (!isJsonObject(entry) || typeof entry["key"] !== "string" || entry["value"] === undefined)
        return err([diag("invalidValue", `$.${field}`, "malformed dictionary entry")]);
      if (map.has(entry["key"]))
        return err([diag("invalidValue", `$.${field}`, "duplicate dictionary key")]);
      map.set(entry["key"], entry["value"]);
    }
    out[field] = Object.fromEntries(map);
  }
  return ok(out);
}
