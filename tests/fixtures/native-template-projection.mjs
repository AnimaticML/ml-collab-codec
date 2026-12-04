import assert from "node:assert/strict";
import {
  Authority,
  CompositionIndex,
  compositionComponents,
  compositionValidator,
  createAllocator,
  decodeDocumentJson,
  defineDocumentSchema,
  fromTable,
  parseDocument,
  planSemanticAction,
  previewCompositionImpact,
  projectComposition,
  submitSemanticPlan,
  serializeDocument,
  toTable,
} from "ml-collab-codec";
import { component, join, object, submit, value } from "../../examples/lib/composition.mjs";

const string = { type: "string" };
const schema = defineDocumentSchema({
  id: "binding-activity",
  version: "1",
  rootTag: "root",
  components: {
    ...compositionComponents,
    root: component(object(), ["compositionDefinition", "compositionOccurrence"]),
  },
});
const field = (id, path, contract, extra = {}) => ({
  id,
  tag: "compositionField",
  props: { scope: "form", path, ...(contract === undefined ? {} : { contract }), ...extra },
});
const occurrence = (id, values) => ({
  id,
  tag: "compositionOccurrence",
  props: { definition: "template", version: "1", scope: "form", values },
});
const condition = (equals) => ({ path: "kind", equals });
const definition = {
  id: "template",
  tag: "compositionDefinition",
  props: { version: "1", fragment: [{ id: "display", tag: "label", props: {} }] },
  content: [
    field("kind", "kind", { ...string, default: "full" }),
    field("detail", "detail", string, { required: true, when: condition("full") }),
    field("note", "note", string),
    field("note-in-short", "note", undefined, {
      when: condition("short"),
      target: "display",
      property: "text",
    }),
  ],
};
const content = [
  definition,
  occurrence("short", { kind: "short", note: "Visible" }),
  occurrence("full", {}),
];
function tableFor(content) {
  const document = value(
    decodeDocumentJson(
      {
        schemaId: schema.id,
        schemaVersion: schema.version,
        root: { id: "root", tag: "root", props: {}, content },
      },
      schema,
    ),
  );
  return toTable(document, createAllocator());
}
const table = tableFor(content);
const index = new CompositionIndex();
for (const [id, isFull] of [
  ["short", false],
  ["full", true],
]) {
  const cold = projectComposition(table, id);
  assert.deepEqual(index.project(table, id), cold);
  const [result] = cold;
  assert.deepEqual(result.bindings, [
    { field: "kind", path: "kind", owner: id, active: true, value: id },
    { field: "detail", path: "detail", owner: id, active: isFull, value: undefined },
    { field: "note", path: "note", owner: id, active: true, value: isFull ? undefined : "Visible" },
    {
      field: "note-in-short",
      path: "note",
      owner: id,
      active: !isFull,
      value: isFull ? undefined : "Visible",
    },
  ]);
  assert.deepEqual(result.missing, isFull ? ["detail"] : []);
  assert.equal(result.content[0].props.text, isFull ? undefined : "Visible");
}

function sharedTarget() {
  const binding = (id, when) =>
    field(id, id, string, { when, target: "display", property: "text" });
  const fields = [
    field("kind", "kind", string),
    field("other", "other", string),
    binding("shortText", condition("short")),
    binding("fullText", condition("full")),
  ];
  const withFields = (content) => ({ ...definition, content });
  const draft = (content) =>
    tableFor([
      withFields(content),
      occurrence("short", { kind: "short", shortText: "Excerpt" }),
      occurrence("full", { kind: "full", fullText: "Report" }),
    ]);
  const base = draft(fields);
  assert.equal(compositionValidator()(base, [], base), null);
  const index = new CompositionIndex();
  for (const [id, expected] of [
    ["short", "Excerpt"],
    ["full", "Report"],
  ]) {
    const cold = projectComposition(base, id);
    assert.deepEqual(index.project(base, id), cold);
    assert.equal(cold[0].content[0].id, "display");
    assert.equal(cold[0].content[0].props.text, expected);
    assert.deepEqual(
      cold[0].bindings
        .filter((binding) => binding.path.endsWith("Text"))
        .map((binding) => binding.active),
      id === "short" ? [true, false] : [false, true],
    );
  }
  const invalidConditions = [undefined, condition("short"), { path: "other", equals: "full" }];
  const authority = Authority.create("room", "epoch", base, {
    schema,
    validators: [compositionValidator()],
  });
  const alice = join(authority, "alice");
  for (const invalid of invalidConditions) {
    const bad = draft([...fields.slice(0, 3), binding("fullText", invalid)]);
    assert.match(compositionValidator()(bad, [], bad), /duplicate binding target/);
    alice.transact((b) => b.set("fullText", "when", invalid));
    assert.match(submit(authority, alice).reason, /duplicate binding target/);
  }
  assert.equal(authority.getRevision(), 0);
}

function validateDraft() {
  const fields = [
    field("email", "email", string, { required: true }),
    field("link", "link", string, { target: "display", property: "link" }),
  ];
  const base = tableFor([
    { ...definition, content: fields },
    occurrence("answer", { link: "available" }),
  ]);
  const calls = [];
  const options = {
    validateDraft: (result) => {
      calls.push("draft");
      assert.deepEqual(result.missing, ["email"]);
      return result.content[0].props.link === "available" ? null : "unresolved draft link";
    },
    validateResult: () => {
      calls.push("complete");
      return null;
    },
  };
  const valid = projectComposition(base, "answer", options);
  assert.deepEqual(valid[0].missing, ["email"]);
  const index = new CompositionIndex(options);
  assert.deepEqual(index.project(base, "answer"), valid);
  const authority = Authority.create("room", "epoch", base, {
    schema,
    validators: [compositionValidator(options)],
  });
  const alice = join(authority, "alice");
  alice.transact((b) => b.set("answer", ["values", "link"], "missing-target"));
  const invalid = alice.getSnapshot().table;
  assert.deepEqual(
    projectComposition(invalid, "answer", { validateResult: options.validateResult })[0].missing,
    ["email"],
  );
  assert.throws(() => projectComposition(invalid, "answer", options), /unresolved draft link/);
  assert.throws(() => index.project(invalid, "answer"), /unresolved draft link/);
  assert.match(submit(authority, alice).reason, /unresolved draft link/);
  assert.equal(authority.getRevision(), 0);
  assert(!calls.includes("complete"));
  alice.transact((b) => b.set("answer", ["values", "email"], "filled"));
  assert.equal(submit(authority, alice).outcome, "applied");
  assert.deepEqual(projectComposition(authority.getTable(), "answer", options)[0].missing, []);
  assert(calls.includes("complete"));
}

function waitingActivity() {
  const fields = [
    field("kind", "kind", string),
    field("detail", "detail", string, { required: true, when: condition("full") }),
  ];
  const base = tableFor([{ ...definition, content: fields }, occurrence("answer", {})]);
  const reopened = value(
    parseDocument(serializeDocument(fromTable(base, schema.id, schema.version), schema), schema),
  );
  const table = toTable(reopened, createAllocator());
  const client = join(Authority.create("room", "epoch", table, { schema }), "alice");
  const index = new CompositionIndex();
  for (const [kind, active, waitingFor, missing] of [
    [undefined, false, "kind", []],
    ["short", false, undefined, []],
    ["full", true, undefined, ["detail"]],
  ]) {
    if (kind !== undefined) client.transact((b) => b.set("answer", ["values", "kind"], kind));
    const state = client.getSnapshot().table;
    const cold = projectComposition(state, "answer");
    assert.deepEqual(index.project(state, "answer"), cold);
    const detail = cold[0].bindings.find((binding) => binding.field === "detail");
    assert.equal(detail.active, active);
    assert.equal(detail.waitingFor, waitingFor);
    assert.deepEqual(cold[0].missing, missing);
  }
}

sharedTarget();
validateDraft();
waitingActivity();

function indexedItem() {
  const definition = {
    id: "items",
    tag: "compositionDefinition",
    props: { version: "1" },
    content: [field("title", "title", string)],
  };
  const repeated = (id, items) => ({
    ...occurrence(id),
    props: { definition: "items", version: "1", scope: "form", repeat: "cards" },
    content: items.map((id) => ({ id, tag: "compositionItem", props: { values: { title: id } } })),
  });
  const table = tableFor([
    definition,
    repeated(
      "list",
      Array.from({ length: 500 }, (_, i) => `item-${i}`),
    ),
    repeated("other", ["foreign"]),
  ]);
  const index = new CompositionIndex();
  const one = index.projectItem(table, "list", "item-250");
  assert.deepEqual(index.counts, { inferred: 1, evaluated: 1 });
  assert.equal(one.owner, "item-250");
  assert.deepEqual(one, projectComposition(table, "list")[250]);
  assert.throws(() => index.projectItem(table, "list", "foreign"), /does not belong/);
  const client = join(Authority.create("room", "epoch", table), "alice");
  client.transact((builder) => builder.moveNode("item-250", "list", 0));
  assert.equal(index.projectItem(client.getSnapshot().table, "list", "item-250"), one);
  assert.equal(index.counts.evaluated, 1);
  assert.equal(index.project(client.getSnapshot().table, "list")[0], one);
  assert.equal(index.counts.evaluated, 500);
}
indexedItem();

function slotSources() {
  const note = { tag: "note", props: {}, content: ["Same"] };
  const fragment = [{ id: "display", tag: "slot", props: {}, content: [note] }];
  const template = {
    ...definition,
    props: { version: "1", fragment },
    content: [
      field("slot", "slot", { type: "array" }, { target: "display", property: "$content" }),
    ],
  };
  const repeat = {
    ...occurrence("repeat"),
    props: { definition: "template", version: "1", scope: "form", repeat: "cards" },
    content: [
      { id: "fallback", tag: "compositionItem", props: {} },
      { id: "supplied", tag: "compositionItem", props: { values: { slot: [note] } } },
    ],
  };
  const unrelated = { ...template, id: "other", content: [] };
  const other = occurrence("other-answer", {});
  other.props.definition = "other";
  const base = tableFor([
    template,
    repeat,
    unrelated,
    other,
    occurrence("default-answer", {}),
    occurrence("filled-answer", { slot: [note] }),
  ]);
  const index = new CompositionIndex();
  const results = projectComposition(base, "repeat");
  assert.deepEqual(index.project(base, "repeat"), results);
  assert.deepEqual(results[0].content, results[1].content);
  const source = (result) =>
    result.contentSources.find(({ position }) => position.join(".") === "0.0.0").source;
  assert.deepEqual(source(results[0]), { kind: "definition", owner: "template", path: [0, 0, 0] });
  assert.deepEqual(source(results[1]), {
    kind: "binding",
    owner: "supplied",
    field: "slot",
    valuePath: "slot",
    path: [0, 0],
  });
  const authority = Authority.create("room", "epoch", base, {
    schema,
    validators: [compositionValidator()],
  });
  const client = join(authority, "alice");
  client.transact((b) => b.moveNode("supplied", "repeat", 0));
  assert.equal(submit(authority, client).outcome, "applied");
  assert.equal(source(index.project(authority.getTable(), "repeat")[0]).owner, "supplied");
  const state = authority.getTable();
  const contentPath = (indexes) =>
    indexes.flatMap((index, depth) => (depth ? ["content", index] : [index]));
  const fallback = source(results[0]);
  const draft = planSemanticAction(
    state,
    "fragment/1",
    [],
    {
      rule: "fallback",
      apply: (b) =>
        b.set(fallback.owner, ["fragment", ...contentPath(fallback.path)], "Fallback moved"),
    },
    [],
  );
  assert.deepEqual(previewCompositionImpact(state, "template", draft), [
    { occurrence: "default-answer", changed: true },
    { occurrence: "filled-answer", changed: false },
    { occurrence: "repeat", changed: true },
  ]);
  assert.equal(authority.getTable(), state);
  submitSemanticPlan(client, draft);
  assert.equal(submit(authority, client).outcome, "applied");
  const getText = (item) =>
    projectComposition(authority.getTable(), "repeat").find(({ owner }) => owner === item)
      .content[0].content[0].content[0];
  assert.equal(getText("fallback"), "Fallback moved");
  assert.equal(getText("supplied"), "Same");
  const supplied = source(results[1]);
  client.transact((b) =>
    b.set(
      supplied.owner,
      ["values", supplied.valuePath, ...contentPath(supplied.path)],
      "Local edit",
    ),
  );
  assert.equal(submit(authority, client).outcome, "applied");
  assert.equal(getText("supplied"), "Local edit");
  assert.equal(getText("fallback"), "Fallback moved");
}
slotSources();

function partialObjectVariant() {
  const branch = (layout, required) => ({
    type: "object",
    properties: { layout: { const: layout } },
    required,
  });
  const contract = {
    type: "object",
    properties: { layout: string, appendix: string },
    oneOf: [branch("summary", ["layout"]), branch("detailed", ["layout", "appendix"])],
  };
  const base = tableFor([
    { ...definition, content: [field("report", "report", contract)] },
    occurrence("draft", {}),
  ]);
  const authority = Authority.create("draft", "epoch", base, {
    validators: [compositionValidator()],
  });
  const client = join(authority, "editor");
  function fill(report) {
    client.transact((builder) => builder.set("draft", ["values", "report"], report));
    return submit(authority, client);
  }
  assert.equal(fill({ layout: "detailed" }).outcome, "applied");
  const saved = serializeDocument(
    fromTable(authority.getTable(), schema.id, schema.version),
    schema,
  );
  const reopened = toTable(value(parseDocument(saved, schema)), createAllocator());
  const [draft] = projectComposition(reopened, "draft");
  assert.deepEqual(draft.values, { report: { layout: "detailed" } });
  assert.deepEqual(draft.missing, ["report.appendix"]);
  assert.deepEqual(new CompositionIndex().project(reopened, "draft"), [draft]);
  assert.equal(fill({ layout: "detailed", appendix: 4 }).outcome, "rejected");
  assert.equal(fill({ layout: "other" }).outcome, "rejected");
  assert.equal(fill({ layout: "detailed", appendix: "References" }).outcome, "applied");
  assert.deepEqual(projectComposition(authority.getTable(), "draft")[0].missing, []);
  assert.equal(fill({ layout: "summary" }).outcome, "applied");
  assert.deepEqual(projectComposition(authority.getTable(), "draft")[0].missing, []);
}
partialObjectVariant();
console.log("NATIVE_TEMPLATES_OK");
