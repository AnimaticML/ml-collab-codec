import type { SchemaRef } from "./client-types.ts";
import { DiagnosticError, diag, err, ok } from "./diagnostics.ts";
import type { Result } from "./diagnostics.ts";
import { parseDocument } from "./parser.ts";
import type { SchemaProfile } from "./schema.ts";
import { serializeDocument } from "./serializer.ts";
import { isJsonObject } from "./types.ts";
import type { DocumentModel, JsonValue } from "./types.ts";

const PREFIX = "sdl.source/1 ";

function sameProfile(a: SchemaRef, b: SchemaRef): boolean {
  return a.id === b.id && a.version === b.version;
}

/** Save a readable tagged document with an explicit schema identity. */
export function serializePinnedSource(model: DocumentModel, profile: SchemaProfile): string {
  const schema = { id: model.schemaId, version: model.schemaVersion };
  if (!sameProfile(schema, profile))
    throw new DiagnosticError([
      diag("invalidSchema", "$.schema", "document and source profile differ"),
    ]);
  return `${PREFIX}${JSON.stringify(schema)}\n${serializeDocument(model, profile)}`;
}

/** Read the pins and tagged payload without interpreting the document body. */
export function readPinnedSource(
  file: string,
): Result<{ readonly schema: SchemaRef; readonly source: string }> {
  const end = file.indexOf("\n");
  const invalid = () =>
    err<never>([diag("invalidSchema", "$.schema", "invalid pinned source header")]);
  if (end < 0 || !file.startsWith(PREFIX)) return invalid();
  let tag: JsonValue;
  try {
    tag = JSON.parse(file.slice(PREFIX.length, end)) as JsonValue;
  } catch {
    return invalid();
  }
  if (!isJsonObject(tag)) return invalid();
  const { id, version } = tag;
  if (
    typeof id !== "string" ||
    id.length === 0 ||
    typeof version !== "string" ||
    version.length === 0
  )
    return invalid();
  return ok({ schema: { id, version }, source: file.slice(end + 1) });
}

/** Open using only an exact profile supplied by the host's trusted catalog. */
export function parsePinnedSource(
  file: string,
  resolve: (schema: SchemaRef) => SchemaProfile | undefined,
): Result<DocumentModel> {
  const envelope = readPinnedSource(file);
  if (!envelope.ok) return envelope;
  const { schema, source } = envelope.value;
  const profile = resolve(schema);
  if (profile === undefined || !sameProfile(schema, profile))
    return err([
      diag(
        "invalidSchema",
        "$.schema",
        `source requires schema "${schema.id}" version "${schema.version}"`,
      ),
    ]);
  return parseDocument(source, profile);
}
