import { ChangeBuilder } from "./builder.ts";
import type { Change } from "./change.ts";
import type { Exclusion, PendingEntry } from "./client-queue.ts";
import { liveChain } from "./client-queue.ts";
import type { SyncState } from "./client-state.ts";
import { exclude } from "./client-state.ts";
import type { Client } from "./client.ts";
import type { GroupRecord, Handle } from "./history.ts";
import type { RequestId } from "./identity.ts";
import { requestKey } from "./identity.ts";
import { ApplyError } from "./staging.ts";
import { isConflict, transformPair } from "./transform.ts";

/**
 * Outcome of an undo/redo command. `requested` enqueued a new request linked
 * to the group; `deferred` waits for an in-flight member's receipt;
 * `cancelledLocally` removed only unsent work; `queued` runs after publication.
 */
export type UndoResult =
  | { readonly status: "queued"; readonly group?: string }
  | {
      readonly status: "requested";
      readonly group: string;
      readonly request: RequestId;
      readonly dropped: number;
    }
  | { readonly status: "cancelledLocally" | "deferred" | "pending"; readonly group: string }
  | { readonly status: "noRemainingEffect"; readonly group: string; readonly dropped: number }
  | { readonly status: "conflict"; readonly group: string; readonly reason: string }
  | { readonly status: "unavailable"; readonly group?: string };

export type UndoAvailability =
  | {
      readonly status: "eligible" | "waitingForReceipt" | "pending" | "localOnly";
      readonly group: string;
    }
  | Extract<UndoResult, { status: "conflict" | "noRemainingEffect" | "unavailable" }>;

function mappedHandle(state: SyncState, group: GroupRecord, handle: Handle) {
  if ("conflict" in handle)
    return { status: "conflict", group: group.id, reason: handle.conflict } as const;
  if (handle.changes.length === 0)
    return { status: "noRemainingEffect", group: group.id, dropped: handle.dropped } as const;
  const rebased = transformPair(handle.changes, liveChain(state.pending));
  if (isConflict(rebased))
    return {
      status: "conflict",
      group: group.id,
      reason: `conflicts with pending local work: ${rebased.detail}`,
    } as const;
  return { status: "eligible", changes: rebased.a, dropped: handle.dropped } as const;
}

function submitHandle(
  client: Client,
  group: GroupRecord,
  handle: Handle,
  relation: "undoOf" | "redoOf",
): UndoResult {
  const mapped = mappedHandle(client.state, group, handle);
  if (mapped.status !== "eligible") {
    if (mapped.status === "noRemainingEffect") client.history.markSpent(group.id);
    return mapped;
  }
  let result;
  try {
    result = client.author(
      (builder) => mapped.changes.forEach((change: Change) => builder.record(change)),
      { [relation]: group.id },
      relation === "undoOf" ? "undo" : "redo",
    );
  } catch (error) {
    if (error instanceof ApplyError)
      return { status: "conflict", group: group.id, reason: error.code };
    throw error;
  }
  if (result.status !== "applied")
    return { status: "noRemainingEffect", group: group.id, dropped: mapped.dropped };
  client.history.setPending(group.id, result.request.seq);
  return { status: "requested", group: group.id, request: result.request, dropped: mapped.dropped };
}

function localMembers(state: SyncState, group: GroupRecord) {
  return state.pending.filter((entry) => entry.meta.group === group.id);
}

function dropMembers(state: SyncState, members: readonly PendingEntry[]) {
  return exclude(
    state,
    new Map<string, Exclusion>(members.map((entry) => [requestKey(entry.id), { kind: "drop" }])),
  );
}

function onlyLocal(group: GroupRecord, members: readonly PendingEntry[]): boolean {
  return (
    group.members.length === members.length ||
    ("changes" in group.undo && group.undo.changes.length === 0)
  );
}

/** Inspect current local undo eligibility without consuming identity or publishing a change. */
export function previewUndo(client: Client, target: string): UndoAvailability {
  const group = client.history.get(target);
  if (group?.state !== "active") return { status: "unavailable", group: target };
  if (group.pendingRequest !== undefined) return { status: "pending", group: target };
  const members = localMembers(client.state, group);
  if (members.some((entry) => entry.state !== "unsent"))
    return { status: "waitingForReceipt", group: target };
  if (members.length > 0 && onlyLocal(group, members))
    return { status: "localOnly", group: target };
  const state = members.length === 0 ? client.state : dropMembers(client.state, members).state;
  const mapped = mappedHandle(state, group, group.undo);
  if (mapped.status !== "eligible") return mapped;
  try {
    const builder = new ChangeBuilder(state.visible, { replica: client.replica, seq: 1 });
    for (const change of mapped.changes) builder.record(change);
    return builder.changes.length > 0
      ? { status: "eligible", group: target }
      : { status: "noRemainingEffect", group: target, dropped: mapped.dropped };
  } catch (error) {
    if (error instanceof ApplyError)
      return { status: "conflict", group: target, reason: error.code };
    throw error;
  }
}

/**
 * Collaborative undo of an own group (v3 §8): unsent members are cancelled
 * locally, an in-flight member defers the undo until its outcome is known,
 * and confirmed members are cancelled by a new request built from the
 * group's current-context handle rebased over pending local work.
 */
export function runUndo(client: Client, target?: string): UndoResult {
  const group = target === undefined ? client.history.latestUndoable() : client.history.get(target);
  if (group === undefined)
    return target === undefined
      ? { status: "unavailable" }
      : { status: "unavailable", group: target };
  if (group.state !== "active") return { status: "unavailable", group: group.id };
  if (group.pendingRequest !== undefined) return { status: "pending", group: group.id };
  const members = localMembers(client.state, group);
  if (members.some((entry) => entry.state !== "unsent")) {
    client.deferUndo(group.id);
    return { status: "deferred", group: group.id };
  }
  if (members.length > 0) {
    client.commitStep(dropMembers(client.state, members), "undo");
    if (onlyLocal(group, members)) {
      client.history.markSpent(group.id);
      return { status: "cancelledLocally", group: group.id };
    }
  }
  return submitHandle(client, group, group.undo, "undoOf");
}

export function runRedo(client: Client, target?: string): UndoResult {
  const group = target === undefined ? client.history.latestRedoable() : client.history.get(target);
  if (group === undefined)
    return target === undefined
      ? { status: "unavailable" }
      : { status: "unavailable", group: target };
  if (group.state !== "undone" || group.redo === undefined)
    return { status: "unavailable", group: group.id };
  if (group.pendingRequest !== undefined) return { status: "pending", group: group.id };
  return submitHandle(client, group, group.redo, "redoOf");
}
