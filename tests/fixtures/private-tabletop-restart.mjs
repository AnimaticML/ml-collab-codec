import assert from "node:assert/strict";
import {
  Authority,
  AuthorityHost,
  ChangeBuilder,
  CONTROL_PROFILE,
  OPERATION_FORMAT,
  ROOT_ID,
  canonicalJson,
  projectTable,
} from "ml-collab-codec";
import { gameRules, initialTable, reconnect, schema } from "../../examples/private-tabletop.mjs";
import { FakeStore } from "../support/fake-store.ts";

const actors = ["alice", "bob", "observer"];

async function openRoom(store, lead) {
  const rules = gameRules(lead);
  const authorize = (actor, changes, table) => {
    if (table.get(ROOT_ID).props.lead !== lead) return false;
    const [first, second] = changes;
    if (first?.kind !== "nodeInsert") return false;
    const action =
      first.subtree.tag === "reveal" && second?.kind === "nodeDelete"
        ? ["play", { cardId: second.subtree.id }]
        : first.subtree.tag === "card"
          ? ["deal", {}]
          : undefined;
    if (!action) return false;
    const draft = new ChangeBuilder(table, first.origin);
    return (
      rules[action[0]](table, actor, action[1], draft) &&
      canonicalJson(draft.changes) === canonicalJson(changes)
    );
  };
  const authorityHost = await AuthorityHost.open(
    store,
    schema,
    () => Authority.create("lantern-room", "epoch-1", initialTable(lead), { schema }),
    { schema, authorize },
  );
  if (authorityHost.authority.getTable().get(ROOT_ID).props.lead !== lead)
    throw new Error("room policy pin differs");
  return {
    get authority() {
      return authorityHost.authority;
    },
    view(actor) {
      return projectTable(authorityHost.authority.getTable(), schema, actor);
    },
    // The transport retains this exact server-side envelope while a command is in flight.
    command(actor, name, params, replica, seq) {
      const authority = authorityHost.authority;
      const table = authority.getTable();
      const draft = new ChangeBuilder(table, { replica, seq });
      const changes = rules[name](table, actor, params, draft) ? draft.changes : [];
      return {
        profile: CONTROL_PROFILE,
        opFormat: OPERATION_FORMAT,
        ...authority.scope(),
        replica,
        seq,
        baseRevision: authority.getRevision(),
        changes,
        meta: {},
      };
    },
    submit(envelope, actor) {
      return authorityHost.submit(envelope, { actor });
    },
    checkpoint() {
      return authorityHost.checkpoint(0);
    },
  };
}

function participants(room, prefix) {
  return actors.map((actor) => {
    const client = reconnect(room, actor, `${prefix}-${actor}`);
    const table = client.getSnapshot().table;
    return [...table].sort();
  });
}

const store = new FakeStore();
let host = await openRoom(store, "sun");
const deal = host.command("dealer", "deal", {}, "dealer", 1);
assert.equal((await host.submit(deal, "dealer")).receipt.outcome, "applied");
const denied = host.command("alice", "play", { cardId: "card-a" }, "denied", 1);
assert.equal((await host.submit(denied, "bob")).receipt.outcome, "rejected");
const first = host.command("alice", "play", { cardId: "card-a" }, "alice-action", 1);
const firstReceipt = (await host.submit(first, "alice")).receipt;
assert.equal(firstReceipt.outcome, "applied");
const before = participants(host, "before");
assert.deepEqual(await host.checkpoint(), { revision: 2, restartRetainedFrom: 2 });
host = undefined;

await assert.rejects(openRoom(store, "moon"), /policy pin differs/);
host = await openRoom(store, "sun");
assert.deepEqual(participants(host, "after"), before);
const replay = await host.submit(JSON.parse(JSON.stringify(first)), "alice");
assert.equal(replay.duplicate, true);
assert.deepEqual(replay.receipt, firstReceipt);
assert.equal(host.authority.getRevision(), 2);
await assert.rejects(host.submit(first, "bob"), /different authenticated actor/);
const wrongOwner = host.command("bob", "play", { cardId: "card-b" }, "wrong-owner", 1);
assert.equal((await host.submit(wrongOwner, "alice")).receipt.outcome, "rejected");
const next = host.command("bob", "play", { cardId: "card-b" }, "bob-action", 1);
assert.equal((await host.submit(next, "bob")).receipt.outcome, "applied");
assert.equal(host.authority.getRevision(), 3);
assert.deepEqual(host.view("observer").get("table").children, ["reveal-card-a", "reveal-card-b"]);
assert(!host.view("observer").has("card-extra"));
assert(host.view("alice").has("card-extra"));
assert(!JSON.stringify(participants(host, "final")[2]).includes("Hidden Lantern"));
console.log("PRIVATE_RESTART_OK");
