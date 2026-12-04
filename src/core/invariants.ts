import { diag } from "./diagnostics.ts";
import type { Diagnostic } from "./diagnostics.ts";
import type { Change } from "./change.ts";
import type { SchemaProfile } from "./schema.ts";
import { getComponentSchema, propertyAtPath } from "./schema.ts";
import type { Table } from "./table.ts";
import { incrementalIssues } from "./validate.ts";

/**
 * A trusted final-candidate check. It sees the accepted state before the
 * request, the complete candidate, and the effective primitives; it returns
 * a safe reason string to reject, or null. Validators are registered by
 * code, never loaded from documents.
 */
export type CandidateValidator = (
  candidate: Table,
  changes: readonly Change[],
  before: Table,
) => string | null;

export interface CandidateDiagnostic extends Diagnostic {
  /** Property address relative to the node when available. */
  readonly propertyPath?: string;
}

const INVALID_DELTA = "delta targets a field that is not declared additive";

/** Read-only, bounded preview of the same checks used for schema-backed admission. */
export function previewCandidate(
  profile: SchemaProfile,
  candidate: Table,
  changes: readonly Change[],
  before: Table,
): readonly CandidateDiagnostic[] {
  const out: CandidateDiagnostic[] = [];
  for (const change of changes) {
    if (change.kind !== "delta") continue;
    const props = getComponentSchema(profile, candidate.get(change.node)?.tag ?? "")?.props;
    if (propertyAtPath(props, change.path)?.additive === true) continue;
    const propertyPath = change.path.join(".");
    out.push({
      ...diag("capabilityUnsupported", `${change.node}.props.${propertyPath}`, INVALID_DELTA, {
        nodeId: change.node,
      }),
      propertyPath,
    });
  }
  const issues = incrementalIssues(profile, before, candidate, changes);
  for (const issue of issues.slice(0, Math.max(0, 64 - out.length))) {
    const prefix = `${issue.nodeId}.props.`;
    out.push(
      issue.nodeId !== undefined && issue.path.startsWith(prefix)
        ? { ...issue, propertyPath: issue.path.slice(prefix.length) }
        : issue,
    );
  }
  return out.slice(0, 64);
}

/**
 * The recommended schema-backed validator (SPEC 7, v3 §5.1): every final
 * candidate must satisfy the declared schema -- property types and
 * constraints at every depth, required fields, content modes, allowed
 * nesting, identity, and domain references anywhere in the document -- and
 * relative deltas are accepted only on fields declared `x-additive`.
 * Constraints come from the trusted schema, never from a client payload.
 * Intermediate states inside one request may be invalid.
 */
export function schemaValidator(profile: SchemaProfile): CandidateValidator {
  return (candidate, changes, before) => {
    const first = previewCandidate(profile, candidate, changes, before)[0];
    return first === undefined
      ? null
      : first.message === INVALID_DELTA
        ? INVALID_DELTA
        : `schema: ${first.path}: ${first.message}`;
  };
}
