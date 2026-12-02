import assert from "node:assert/strict";
import { copyCompositionFragment, decodeDocumentJson, defineDocumentSchema } from "ml-collab-codec";
import { component, object, value } from "../../examples/lib/composition.mjs";

const string = { type: "string" };
const entry = (kind, role) =>
  object({
    kind: { ...string, const: kind },
    key: { ...string, ...(role === undefined ? {} : { "x-reference": role }) },
  });
const branches = [entry("definition", "definition"), entry("link", "reference"), entry("note")];
const node = (id, kind, key) => ({ id, tag: "item", props: { entry: { kind, key } } });
const profile = (contract, defs = {}) =>
  defineDocumentSchema({
    id: "fragment-copy",
    version: "1",
    rootTag: "board",
    $defs: defs,
    components: {
      board: component(object(), ["item"]),
      item: component(object({ entry: contract })),
    },
  });
const keysOf = (fragment) => fragment.map(({ props }) => props.entry.key);
const allocator = (prefix) => {
  let next = 0;
  return () => `${prefix}-${++next}`;
};

const validate = (schema, content) =>
  value(
    decodeDocumentJson(
      {
        schemaId: schema.id,
        schemaVersion: schema.version,
        root: { id: "board", tag: "board", props: {}, content },
      },
      schema,
    ),
  );

for (const schema of [
  profile({ oneOf: branches }),
  profile({ $ref: "#/$defs/entry" }, { entry: { oneOf: branches } }),
  profile(
    { oneOf: branches.map((_, i) => ({ $ref: `#/$defs/branch${i}` })) },
    Object.fromEntries(branches.map((branch, i) => [`branch${i}`, branch])),
  ),
]) {
  const input = [
    node("def", "definition", "local"),
    node("internal", "link", "local"),
    node("external", "link", "outside"),
    node("note", "note", "local"),
  ];
  const original = validate(schema, input).root.content;
  const copies = ["first", "second"].map((prefix) =>
    copyCompositionFragment(original, schema, allocator(prefix)),
  );
  for (const copy of copies) {
    const [key] = keysOf(copy);
    assert.notEqual(key, "local");
    assert.deepEqual(keysOf(copy), [key, key, "outside", "local"]);
    validate(schema, copy);
  }
  const identities = [...original, ...copies.flat()].map(({ id }) => id);
  assert.equal(new Set(identities).size, identities.length);
  assert.notEqual(keysOf(copies[0])[0], keysOf(copies[1])[0]);
  assert.deepEqual(original, validate(schema, input).root.content);
}

const ambiguous = [entry("same", "definition"), entry("same", "reference")];
for (const [schema, kind] of [
  [profile({ oneOf: ambiguous }), "same"],
  [profile({ oneOf: branches }), "unknown"],
  [profile({ anyOf: ambiguous }), "same"],
]) {
  const original = node("original", kind, "local");
  const [copy] = copyCompositionFragment([original], schema, allocator("opaque"));
  assert.notEqual(copy.id, original.id);
  assert.deepEqual(copy.props, original.props);
}

const commonEntry = (role, branchRole) => ({
  ...object({ key: { ...string, "x-reference": role } }),
  oneOf: [
    {
      ...object({
        kind: { ...string, const: "selected" },
        ...(branchRole === undefined ? {} : { key: { ...string, "x-reference": branchRole } }),
      }),
      additionalProperties: true,
    },
    { ...object({ kind: { ...string, const: "other" } }), additionalProperties: true },
  ],
  additionalProperties: true,
});
const commonProfile = (branchRole) =>
  defineDocumentSchema({
    id: "common-roles",
    version: "1",
    rootTag: "board",
    components: {
      board: component(object(), ["definition", "link", "note"]),
      definition: component(object({ entry: commonEntry("definition", branchRole) })),
      link: component(object({ entry: commonEntry("reference") })),
      note: component(object({ entry: object({ kind: string, key: string }) })),
    },
  });
const commonFragment = [
  { ...node("def", "selected", "local"), tag: "definition" },
  { ...node("internal", "selected", "local"), tag: "link" },
  { ...node("external", "selected", "outside"), tag: "link" },
  { ...node("note", "selected", "local"), tag: "note" },
];
for (const branchRole of [undefined, "definition"]) {
  const schema = commonProfile(branchRole);
  const original = validate(schema, commonFragment).root.content;
  const copy = copyCompositionFragment(original, schema, allocator("common"));
  const [key] = keysOf(copy);
  assert.notEqual(key, "local");
  assert.deepEqual(keysOf(copy), [key, key, "outside", "local"]);
  assert.deepEqual(keysOf(original), ["local", "local", "outside", "local"]);
  validate(schema, copy);
}
assert.throws(
  () => copyCompositionFragment(commonFragment, commonProfile("reference"), allocator("conflict")),
  /conflicting reference roles/,
);

console.log("NATIVE_TEMPLATES_OK");
