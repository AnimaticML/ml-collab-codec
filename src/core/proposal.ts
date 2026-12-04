import type { Anchor } from "./anchors.ts";
import { anchoredContent, anchoredText, mapAnchorFrom } from "./anchors.ts";
import type { Change } from "./change.ts";
import type { AuthoredBy } from "./builder.ts";
import { diffToChanges } from "./diff.ts";
import type { Table } from "./table.ts";
import type { ComponentNode } from "./types.ts";
import { isConflict, rebase } from "./transform.ts";

/** An unapplied proposal: the author's change expressed against the base (A) they actually read. */
export interface Proposal {
  readonly baseRevision: number;
  readonly changes: readonly Change[];
  readonly scope?: ProposalScope;
}

interface ProposalScope {
  readonly documentId: string;
  readonly historyEpoch: string;
}

export type ProposalRebase =
  | { readonly status: "rebased"; readonly revision: number; readonly changes: readonly Change[] }
  | { readonly status: "conflict"; readonly reason: string }
  | { readonly status: "contextUnavailable"; readonly reason: string };

export interface TransitionSource {
  getRevision(): number;
  scope?(): ProposalScope;
  transitionsSince(
    revision: number,
  ): readonly { readonly changes: readonly Change[] }[] | undefined;
}

/** proposal = diff(A, B): never diff(C, B), which would attribute others' work to the author. */
export function proposeEdit(
  base: { readonly table: Table; readonly revision: number },
  result: ComponentNode,
  author: AuthoredBy,
): Proposal {
  return { baseRevision: base.revision, changes: diffToChanges(base.table, result, author) };
}

/** A proposal whose base is pinned to one document history. */
export function proposeScopedEdit(
  base: { readonly table: Table; readonly revision: number } & ProposalScope,
  result: ComponentNode,
  author: AuthoredBy,
): Proposal {
  const { documentId, historyEpoch } = base;
  return { ...proposeEdit(base, result, author), scope: { documentId, historyEpoch } };
}

function hasScope(proposal: Proposal, source: TransitionSource): boolean {
  if (proposal.scope === undefined) return true;
  const scope = source.scope?.();
  return (
    scope?.documentId === proposal.scope.documentId &&
    scope.historyEpoch === proposal.scope.historyEpoch
  );
}

/**
 * Rebase an unapplied proposal over accepted A→C transitions without
 * touching C. A missing base is an explicit unavailable-context result.
 * Applying the result later is an ordinary request with current checks.
 */
export function rebaseProposal(proposal: Proposal, source: TransitionSource): ProposalRebase {
  if (!hasScope(proposal, source))
    return {
      status: "contextUnavailable",
      reason: "proposal belongs to a different document or history epoch",
    };
  const transitions = source.transitionsSince(proposal.baseRevision);
  if (transitions === undefined)
    return {
      status: "contextUnavailable",
      reason: "the proposal's base revision is no longer retained",
    };
  let changes = proposal.changes;
  for (const transition of transitions) {
    const rebased = rebase(changes, transition.changes);
    if (isConflict(rebased)) return { status: "conflict", reason: rebased.detail };
    changes = rebased;
  }
  return { status: "rebased", revision: source.getRevision(), changes };
}

export interface ProposalRead {
  readonly anchor: Anchor;
  readonly value: string | undefined;
}

export type ProposalReadReview =
  | { readonly status: "unchanged" | "changed"; readonly anchor: Anchor }
  | { readonly status: "removed" | "unavailable"; readonly reason: string };

function readContent(table: Table, anchor: Anchor): string | undefined {
  return anchor.kind === "range" ? anchoredText(table, anchor) : anchoredContent(table, anchor);
}

/** Capture the explicit dependencies a proposal actually read in its base snapshot. */
export function captureProposalReads(table: Table, anchors: readonly Anchor[]): ProposalRead[] {
  return anchors.map((anchor) => ({ anchor, value: readContent(table, anchor) }));
}

/** Review declared reads alongside a read-only rebase against the accepted snapshot. */
export function reviewProposal(
  proposal: Proposal,
  reads: readonly ProposalRead[],
  source: TransitionSource & { getTable(): Table },
): {
  readonly revision: number;
  readonly proposal: ProposalRebase;
  readonly reads: readonly ProposalReadReview[];
} {
  const revision = source.getRevision();
  const rebased = rebaseProposal(proposal, source);
  const table = source.getTable();
  return {
    revision,
    proposal: rebased,
    reads: reads.map((read) => {
      if (rebased.status === "contextUnavailable")
        return { status: "unavailable", reason: rebased.reason };
      if (read.value === undefined)
        return { status: "unavailable", reason: "the original read is unavailable" };
      const mapped = mapAnchorFrom(read.anchor, proposal.baseRevision, source);
      if (mapped.status !== "mapped") return mapped;
      const value = readContent(table, mapped.anchor);
      return value === undefined
        ? { status: "unavailable", reason: "the mapped read is unavailable" }
        : { status: value === read.value ? "unchanged" : "changed", anchor: mapped.anchor };
    }),
  };
}
