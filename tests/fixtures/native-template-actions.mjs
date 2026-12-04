import assert from "node:assert/strict";
import {
  Authority,
  ROOT_ID,
  compositionComponents,
  compositionValidator,
  createAllocator,
  defineDocumentSchema,
  parseDocument,
  planSemanticAction,
  projectComposition,
  submitSemanticPlan,
  toTable,
} from "ml-collab-codec";
import { component, join, object, submit, value } from "../../examples/lib/composition.mjs";

const string = { type: "string" };
const schema = defineDocumentSchema({
  id: "featured-item",
  version: "1",
  rootTag: "root",
  components: {
    ...compositionComponents,
    root: {
      ...component(object({ featured: string, title: string }), [
        "compositionDefinition",
        "compositionOccurrence",
      ]),
      identity: "none",
    },
  },
});
const raw =
  '<root featured="old" title="Cards"><compositionDefinition id="d" version="1" />' +
  '<compositionOccurrence id="repeat" definition="d" scope="item" repeat="cards" version="1">' +
  '<compositionItem id="old" /></compositionOccurrence></root>';
const base = toTable(value(parseDocument(raw, schema)), createAllocator());
const validators = [
  compositionValidator(),
  (candidate) =>
    candidate.get(candidate.get(ROOT_ID).props.featured)?.parentId === "repeat"
      ? null
      : "featured item must belong to the collection",
];
const makePlan = (table, target = "new", checks = {}) =>
  planSemanticAction(
    table,
    "feature-item/1",
    [],
    {
      rule: "insert",
      apply: (builder) => builder.insertNode("repeat", 1, { tag: "compositionItem", id: "new" }),
    },
    [{ rule: "feature", apply: (builder) => builder.set(ROOT_ID, "featured", target) }],
    checks,
  );
assert.throws(() => makePlan(base, "missing", { validators }), /featured item/);

for (const mode of ["apply", "parent-race", "read-race", "invalid"]) {
  const authority = Authority.create("cards", "epoch", base, { schema, validators });
  const alice = join(authority, "alice");
  const bob = join(authority, "bob");
  const plan = makePlan(base, mode === "invalid" ? "missing" : "new");
  assert.deepEqual(
    plan.effects.map(({ rule, requested, change }) => [rule, requested, change.kind]),
    [
      ["insert", true, "nodeInsert"],
      ["feature", false, "set"],
    ],
  );
  assert.equal(plan.effects[0].change.subtree.id, "new");
  const action = submitSemanticPlan(alice, plan);
  const request = alice.nextRequest();
  assert.equal(request.changes[0].subtree.id, "new");
  assert.equal(request.changes[0].origin.replica, alice.replica);
  assert.equal(request.changes[1].after, plan.effects[1].change.after);
  if (mode !== "invalid") {
    bob.transact((builder) => {
      if (mode === "parent-race")
        builder.insertNode("repeat", 0, { tag: "compositionItem", id: "bob" });
      else if (mode === "read-race") {
        builder.insertNode("repeat", 0, { tag: "compositionItem", id: "bob" });
        builder.set(ROOT_ID, "featured", "bob");
      } else builder.set(ROOT_ID, "title", "Bob's edit");
    });
    assert.equal(submit(authority, bob, [alice]).outcome, "applied");
  }
  const decision = authority.submit(request, { actor: "alice" });
  if (mode !== "apply") {
    assert.equal(decision.receipt.outcome, "rejected");
    assert(!authority.getTable().has("new"));
    assert.equal(
      authority.getTable().get(ROOT_ID).props.featured,
      mode === "read-race" ? "bob" : "old",
    );
    continue;
  }
  assert.equal(decision.receipt.outcome, "applied");
  assert.deepEqual(decision.transition.meta.rules, ["insert", "feature"]);
  alice.receive([decision.transition, decision.receipt]);
  assert.deepEqual(
    projectComposition(authority.getTable(), "repeat").map(({ owner }) => owner),
    ["old", "new"],
  );
  assert.equal(alice.undo(action.group).status, "requested");
  assert.equal(submit(authority, alice).outcome, "applied");
  assert.deepEqual(authority.getTable().get(ROOT_ID).props, {
    featured: "old",
    title: "Bob's edit",
  });
  assert(!authority.getTable().has("new"));
}
console.log("NATIVE_TEMPLATES_OK");
