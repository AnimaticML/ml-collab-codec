import assert from "node:assert/strict";
import {
  Authority,
  Client,
  ROOT_ID,
  RestrictedAuthority,
  SequenceAllocator,
  compositionComponents,
  compositionValidator,
  createAllocator,
  decodeDocumentJson,
  defineDocumentSchema,
  inferComposition,
  planCompositionRename,
  projectComposition,
  resolveCompositionPath,
  submitSemanticPlan,
  toTable,
} from "ml-collab-codec";
import { component, join, object, submit, value } from "../../examples/lib/composition.mjs";

const string = { type: "string" };
const schema = defineDocumentSchema({
  id: "rename",
  version: "1",
  rootTag: "board",
  components: {
    ...compositionComponents,
    board: component(object(), ["compositionDefinition", "compositionOccurrence", "vault"]),
    vault: {
      ...component(object({ owner: string }), ["compositionOccurrence"]),
      regionOwner: "owner",
    },
  },
});
const definition = (id, contract, scopes = ["form"]) => ({
  id,
  tag: "compositionDefinition",
  props: { version: "1" },
  content: scopes.map((scope) => ({
    id: `${id}-${scope}`,
    tag: "compositionField",
    props: { scope, path: "person", contract },
  })),
});
const occurrence = (id, name, definition = "template", scope = "form") => ({
  id,
  tag: "compositionOccurrence",
  props: { definition, scope, version: "1", values: { person: { name } } },
});

function snapshot(content) {
  const document = value(
    decodeDocumentJson(
      {
        schemaId: schema.id,
        schemaVersion: schema.version,
        root: { tag: "board", id: "board", props: {}, content },
      },
      schema,
    ),
  );
  return toTable(document, createAllocator());
}

function create(...content) {
  return Authority.create("rename", "epoch", snapshot(content), {
    schema,
    validators: [compositionValidator()],
  });
}

const plan = (editor) =>
  planCompositionRename(editor.getSnapshot().table, "template", "form", "person.name", "alias");

function compoundContracts() {
  for (const keyword of ["oneOf", "anyOf"]) {
    const branches = ["Ada", "Lin"].map((name) =>
      object({ name: { ...string, const: name }, city: { ...string, const: "London" } }),
    );
    const contract = { ...object({ name: string, city: string }, []), [keyword]: branches };
    const answer = occurrence("answer", "Ada");
    answer.props.values.person.city = "London";
    const authority = create(definition("template", contract), answer);
    const editor = join(authority, "alice");
    const before = projectComposition(authority.getTable(), "answer");
    const edit = submitSemanticPlan(editor, plan(editor));
    const receipt = submit(authority, editor);
    assert.equal(receipt.outcome, "applied", receipt.reason);
    const renamed = authority.getTable();
    assert.deepEqual(projectComposition(renamed, "answer")[0].values, {
      person: { alias: "Ada", city: "London" },
    });
    assert.deepEqual(
      renamed.get("template-form").props.contract[keyword],
      ["Ada", "Lin"].map((name) =>
        object({ alias: { ...string, const: name }, city: { ...string, const: "London" } }),
      ),
    );
    for (const [path, input] of [
      ["alias", "Outside"],
      ["city", "Paris"],
    ]) {
      editor.transact((draft) => draft.set("answer", ["values", "person", path], input));
      assert.equal(submit(authority, editor).outcome, "rejected");
    }
    assert.equal(editor.undo(edit.group).status, "requested");
    assert.equal(submit(authority, editor).outcome, "applied");
    assert.deepEqual(authority.getTable().get("template-form").props.contract, contract);
    assert.deepEqual(projectComposition(authority.getTable(), "answer"), before);
  }
}

function occurrenceMembership() {
  const contract = { ...object({ name: string }, []), additionalProperties: true };
  for (const change of ["insert", "retarget", "rescope", "other-definition", "other-scope"]) {
    const authority = create(
      definition("template", contract, ["form", "other"]),
      definition("other", contract),
      occurrence("first", "Ada"),
      ...(change === "retarget" ? [occurrence("second", "Lin", "other")] : []),
      ...(change === "rescope" ? [occurrence("second", "Lin", "template", "other")] : []),
    );
    const alice = join(authority, "alice");
    const bob = join(authority, "bob");
    submitSemanticPlan(alice, plan(alice));
    const queued = alice.nextRequest();
    assert.ok(queued);
    bob.transact((draft) => {
      if (change === "retarget") draft.set("second", "definition", "template");
      else if (change === "rescope") draft.set("second", "scope", "form");
      else
        draft.insertNode(
          ROOT_ID,
          0,
          occurrence(
            "second",
            "Lin",
            change === "other-definition" ? "other" : "template",
            change === "other-scope" ? "other" : "form",
          ),
        );
    });
    assert.equal(submit(authority, bob, [alice]).outcome, "applied");
    const decision = authority.submit(queued, { actor: "alice" });
    assert.equal(decision.kind, "decided");
    if (decision.transition !== undefined) alice.receive(decision.transition);
    const { receipt } = decision;
    alice.receive(receipt);
    const values = (id) => projectComposition(authority.getTable(), id)[0].values;
    if (change === "other-definition" || change === "other-scope") {
      assert.equal(receipt.outcome, "applied", receipt.reason);
      assert.deepEqual(values("first"), { person: { alias: "Ada" } });
      assert.deepEqual(values("second"), { person: { name: "Lin" } });
      continue;
    }
    assert.equal(receipt.reason, "conflict: stale action reads");
    assert.equal(receipt.outcome, "rejected");
    assert.deepEqual(values("first"), { person: { name: "Ada" } });
    assert.deepEqual(values("second"), { person: { name: "Lin" } });
    assert.equal(authority.getTable().get("second").props.definition, "template");
    assert.equal(authority.getTable().get("second").props.scope, "form");
    submitSemanticPlan(alice, plan(alice));
    assert.equal(submit(authority, alice).outcome, "applied");
    assert.deepEqual(values("first"), { person: { alias: "Ada" } });
    assert.deepEqual(values("second"), { person: { alias: "Lin" } });
  }
}

function oldMembershipPlan() {
  const contract = { ...object({ name: string }, []), additionalProperties: true };
  const authority = create(definition("template", contract), occurrence("first", "Ada"));
  const editor = join(authority, "alice");
  submitSemanticPlan(editor, plan(editor));
  const queued = editor.nextRequest();
  assert.ok(queued);
  const legacy = {
    ...queued,
    meta: {
      ...queued.meta,
      guards: queued.meta.guards.filter((guard) => guard.occurrenceScope === undefined),
    },
  };
  const decision = authority.submit(legacy, { actor: "alice" });
  assert.equal(decision.kind, "decided");
  assert.equal(decision.receipt.outcome, "rejected");
  assert.equal(decision.receipt.reason, "conflict: stale action reads");
  assert.deepEqual(projectComposition(authority.getTable(), "first")[0].values, {
    person: { name: "Ada" },
  });
}

function restrictedMembership() {
  const contract = { ...object({ name: string }, []), additionalProperties: true };
  const base = snapshot([
    definition("template", contract, ["form", "other"]),
    occurrence("first", "Ada"),
    {
      tag: "vault",
      id: "vault",
      props: { owner: "bob" },
      content: [occurrence("private", "Lin")],
    },
  ]);
  const authority = new RestrictedAuthority(schema, "rename", "epoch", base, [
    compositionValidator(),
  ]);
  const actor = "alice";
  const editor = new Client({
    ...authority.authority.scope(),
    actor,
    allocator: SequenceAllocator.ephemeral(actor),
    table: authority.view(actor),
    revision: authority.authority.getRevision(),
  });
  assert.equal(editor.getSnapshot().table.has("private"), false);
  submitSemanticPlan(editor, plan(editor));
  const queued = editor.nextRequest();
  assert.ok(queued);
  const decision = authority.submit(queued, { actor }).decision;
  assert.equal(decision.kind, "decided");
  assert.equal(decision.receipt.outcome, "rejected");
  assert.equal(decision.receipt.reason, "not authorized");
  assert.equal(decision.transition, undefined);
  assert.deepEqual(projectComposition(authority.fullView(), "private")[0].values, {
    person: { name: "Lin" },
  });
}

function declaredDestination() {
  const template = definition("template", object({ alias: string }, []));
  template.content.push(
    {
      tag: "compositionField",
      id: "name",
      props: { scope: "form", path: "person.name", contract: string },
    },
    {
      tag: "compositionField",
      id: "other-person",
      props: { scope: "other", path: "person", contract: object({ fresh: string }) },
    },
  );
  const other = occurrence("other", "Lin", "template", "other");
  other.props.values = { person: { fresh: "Lin" } };
  const authority = create(template, occurrence("first", "Ada"), other);
  const editor = join(authority, "alice");
  const before = editor.getSnapshot().table;
  const model = inferComposition(before, "template");
  assert.ok(resolveCompositionPath(model, "form", "person.name"));
  assert.ok(resolveCompositionPath(model, "form", "person.alias"));
  assert.ok(resolveCompositionPath(model, "other", "person.fresh"));

  assert.throws(() => plan(editor), /person\.alias: semantic path already exists/);
  assert.equal(authority.getRevision(), 0);
  assert.equal(editor.nextRequest(), undefined);
  submitSemanticPlan(
    editor,
    planCompositionRename(before, "template", "form", "person.name", "fresh"),
  );
  assert.equal(submit(authority, editor).outcome, "applied");
  assert.deepEqual(projectComposition(authority.getTable(), "first")[0].values, {
    person: { fresh: "Ada" },
  });
  assert.deepEqual(projectComposition(authority.getTable(), "other")[0].values, {
    person: { fresh: "Lin" },
  });
}

function branchDestination() {
  for (const keyword of ["oneOf", "anyOf"]) {
    for (const nesting of [false, true]) {
      const branch = { type: "object", properties: { alias: { ...string, minLength: 3 } } };
      const person = { ...object({ name: string }, []), [keyword]: [branch] };
      const contract = nesting ? object({ address: person }) : person;
      const prefix = nesting ? "person.address" : "person";
      const values = (name, input) => ({
        person: nesting ? { address: { [name]: input } } : { [name]: input },
      });
      const template = definition("template", contract);
      template.content.push(
        ...definition("template", object({ fresh: string }), ["other"]).content,
      );
      const first = occurrence("first", "Ada");
      first.props.values = values("name", "Ada");
      const other = occurrence("other", "Lin", "template", "other");
      other.props.values = { person: { fresh: "Lin" } };
      const authority = create(template, first, other);
      const editor = join(authority, "alice");
      const base = authority.getTable();
      const rename = (name) =>
        planCompositionRename(
          editor.getSnapshot().table,
          "template",
          "form",
          `${prefix}.name`,
          name,
        );

      assert.throws(() => rename("alias"), /semantic path already exists/);
      assert.equal(editor.nextRequest(), undefined);
      assert.equal(authority.getRevision(), 0);
      assert.deepEqual(authority.getTable().get("template-form").props.contract, contract);
      assert.deepEqual(
        projectComposition(authority.getTable(), "first")[0].values,
        values("name", "Ada"),
      );
      assert.equal(authority.getTable(), base);

      submitSemanticPlan(editor, rename("fresh"));
      const receipt = submit(authority, editor);
      assert.equal(receipt.outcome, "applied", receipt.reason);
      const updated = authority.getTable();
      assert.deepEqual(projectComposition(updated, "first")[0].values, values("fresh", "Ada"));
      assert.deepEqual(projectComposition(updated, "other")[0].values, other.props.values);
      const migrated = updated.get("template-form").props.contract;
      assert.deepEqual(nesting ? migrated.properties.address[keyword] : migrated[keyword], [
        branch,
      ]);
    }
  }
}

const cases = {
  compoundContracts,
  occurrenceMembership,
  oldMembershipPlan,
  restrictedMembership,
  declaredDestination,
  branchDestination,
  independentSiblingRename,
};
cases[process.argv[2]]();
console.log("NATIVE_TEMPLATES_OK");

function independentSiblingRename() {
  for (const changed of ["note", "name", "alias", "ancestor"]) {
    const contract = { ...object({ name: string, note: string }, []), additionalProperties: true };
    const answer = occurrence("answer", "Ada");
    answer.props.values.person.note = "old";
    const authority = create(definition("template", contract), answer);
    const alice = join(authority, "alice");
    const bob = join(authority, "bob");
    const edit = submitSemanticPlan(alice, plan(alice));
    const queued = alice.nextRequest();
    assert.ok(queued);
    bob.transact((b) => {
      if (changed === "ancestor") b.set("answer", ["values", "person"], undefined);
      else b.set("answer", ["values", "person", changed], "new");
    });
    assert.equal(submit(authority, bob, [alice]).outcome, "applied");
    const decision = authority.submit(queued, { actor: "alice" });
    assert.equal(decision.kind, "decided");
    if (decision.transition) alice.receive(decision.transition);
    alice.receive(decision.receipt);
    if (changed !== "note") {
      assert.equal(decision.receipt.outcome, "rejected");
      assert.match(decision.receipt.reason, /^conflict:/);
      continue;
    }
    assert.equal(decision.receipt.outcome, "applied", decision.receipt.reason);
    assert.deepEqual(projectComposition(authority.getTable(), "answer")[0].values, {
      person: { alias: "Ada", note: "new" },
    });
    assert.equal(alice.undo(edit.group).status, "requested");
    assert.equal(submit(authority, alice).outcome, "applied");
    assert.deepEqual(projectComposition(authority.getTable(), "answer")[0].values, {
      person: { name: "Ada", note: "new" },
    });
  }
}
