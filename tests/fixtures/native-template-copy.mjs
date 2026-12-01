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
  const validate = (content) =>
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
  const original = validate(input).root.content;
  const copies = ["first", "second"].map((prefix) =>
    copyCompositionFragment(original, schema, allocator(prefix)),
  );
  for (const copy of copies) {
    const [key] = keysOf(copy);
    assert.notEqual(key, "local");
    assert.deepEqual(keysOf(copy), [key, key, "outside", "local"]);
    validate(copy);
  }
  const identities = [...original, ...copies.flat()].map(({ id }) => id);
  assert.equal(new Set(identities).size, identities.length);
  assert.notEqual(keysOf(copies[0])[0], keysOf(copies[1])[0]);
  assert.deepEqual(original, validate(input).root.content);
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

console.log("NATIVE_TEMPLATES_OK");
