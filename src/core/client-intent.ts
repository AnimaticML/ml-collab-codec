import type { Client } from "./client.ts";
import { exclude } from "./client-state.ts";
import type { RequestId } from "./identity.ts";
import { requestKey, sameRequest } from "./identity.ts";

export function cancelUnsent(client: Client, request: RequestId): boolean {
  const unsent = () =>
    client.state.pending.some(
      (entry) => entry.state === "unsent" && sameRequest(entry.id, request),
    );
  if (!unsent()) return false;
  return client.publisher.batch(
    "reconcile",
    () => {
      if (!unsent()) return false;
      client.commitStep(exclude(client.state, new Map([[requestKey(request), { kind: "drop" }]])));
      return true;
    },
    true,
  );
}

export function dismissRetainedIntent(client: Client, request: RequestId): boolean {
  return client.publisher.batch(
    "reconcile",
    () => {
      const retained = client.state.retained.filter((entry) => !sameRequest(entry.id, request));
      if (retained.length === client.state.retained.length) return false;
      client.commitStep({ state: { ...client.state, retained }, mapping: [] }, "reconcile", [
        "retained edit dismissed",
      ]);
      return true;
    },
    client.state.retained.some((entry) => sameRequest(entry.id, request)),
  );
}
