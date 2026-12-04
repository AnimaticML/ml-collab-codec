import type { SchemaRef } from "./client-types.ts";
import { readHeader } from "./checkpoint.ts";
import type { Bootstrap } from "./join.ts";
import { BOOTSTRAP_FORMAT, readBootstrap } from "./join.ts";
import type { SchemaProfile } from "./schema.ts";
import { SnapshotError } from "./snapshot-rows.ts";

const PARTICIPANT_VIEW_FORMAT = "sdl.participant-view/1";

export interface ParticipantViewArtifact extends Omit<Bootstrap, "format" | "scope"> {
  readonly format: typeof PARTICIPANT_VIEW_FORMAT;
  readonly partial: true;
  readonly scope: Extract<Bootstrap["scope"], { kind: "restricted" }>;
}

export function participantViewArtifact(
  bootstrap: Bootstrap,
  principal: string,
): ParticipantViewArtifact {
  return {
    ...bootstrap,
    format: PARTICIPANT_VIEW_FORMAT,
    partial: true,
    scope: { kind: "restricted", principal },
  };
}

/** Open a saved view in an already trusted, authorized context. A file cannot supply that context. */
export function readParticipantView(
  value: unknown,
  schema: SchemaRef | SchemaProfile,
  context: {
    readonly documentId: string;
    readonly historyEpoch: string;
    readonly principal: string;
  },
) {
  const { raw, documentId, historyEpoch } = readHeader(value, PARTICIPANT_VIEW_FORMAT, schema);
  if (raw["partial"] !== true) throw new SnapshotError("participant view must be marked partial");
  if (documentId !== context.documentId || historyEpoch !== context.historyEpoch)
    throw new SnapshotError("participant view belongs to a different document or history epoch");
  const view = readBootstrap({ ...raw, format: BOOTSTRAP_FORMAT }, schema);
  if (view.scope.kind !== "restricted" || view.scope.principal !== context.principal)
    throw new SnapshotError("participant view belongs to a different participant");
  return {
    ...view,
    scope: view.scope,
    partial: true as const,
    schema: { id: schema.id, version: schema.version },
  };
}
