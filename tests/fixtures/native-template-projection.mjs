import assert from "node:assert/strict";
import {
  CompositionIndex,
  compositionComponents,
  createAllocator,
  decodeDocumentJson,
  defineDocumentSchema,
  projectComposition,
  toTable,
} from "ml-collab-codec";
import { component, object, value } from "../../examples/lib/composition.mjs";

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
const table = toTable(document, createAllocator());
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
console.log("NATIVE_TEMPLATES_OK");
