import assert from "node:assert/strict";
import Ajv2020 from "ajv/dist/2020.js";
import {
  decodeDocumentJson,
  decodeProviderOutput,
  defineDocumentSchema,
  encodeProviderOutput,
  exportComponentProperties,
  exportDocument,
} from "ml-collab-codec";

const variants = ["short", "full"].map((kind) => ({ properties: { kind: { const: kind } } }));

for (const oneOf of [variants, [...variants].reverse()]) {
  const schema = defineDocumentSchema({
    id: "shared-layout",
    version: "1",
    rootTag: "report",
    components: {
      report: {
        identity: "none",
        content: { mode: "none" },
        props: {
          type: "object",
          additionalProperties: false,
          required: ["layout"],
          properties: {
            layout: {
              type: "object",
              additionalProperties: false,
              required: ["title", "kind"],
              properties: {
                title: { type: "string", minLength: 1 },
                kind: { type: "string" },
                notes: { type: "string" },
              },
              oneOf,
            },
          },
        },
      },
    },
  });

  for (const provider of ["openai", "anthropic", "gemini"]) {
    const exports = [
      exportComponentProperties(schema, "report", provider),
      exportDocument(schema, provider, "nativeTree"),
      exportDocument(schema, provider, "rowProjection"),
    ];
    for (const exported of exports) {
      const validate = new Ajv2020({
        strict: true,
        allowUnionTypes: true,
      }).compile(exported.requestSchema);
      for (const kind of ["short", "full"]) {
        const props = { layout: { title: "Draft", kind } };
        const native = decodeDocumentJson(
          { schemaId: schema.id, schemaVersion: schema.version, root: { tag: "report", props } },
          schema,
        );
        assert.equal(native.ok, true);
        const input = exported.scope === "document" ? native.value : props;
        const wire = encodeProviderOutput(exported, input, schema);
        assert.ok(validate(wire), JSON.stringify(validate.errors));
        assert.deepEqual(decodeProviderOutput(exported, wire, schema), {
          ok: true,
          value: input,
          diagnostics: [],
        });
        assert.deepEqual(exported.incompatibilities, []);
        assert.ok(exported.localOnly.some((message) => /layout:oneOf exclusivity/.test(message)));

        for (const invalid of [
          { ...props.layout, kind: "other" },
          { kind },
          { ...props.layout, extra: "cannot be sent" },
        ]) {
          const candidate = structuredClone(wire);
          const wireProps = exported.scope === "document" ? candidate.root.props : candidate;
          wireProps.layout = { ...(provider === "openai" ? { notes: null } : {}), ...invalid };
          assert.equal(validate(candidate), false);
          assert.equal(decodeProviderOutput(exported, candidate, schema).ok, false);
        }

        // These profiles leave the shared string length assertion to the native decoder.
        if (provider !== "openai") {
          const candidate = structuredClone(wire);
          const wireProps = exported.scope === "document" ? candidate.root.props : candidate;
          wireProps.layout.title = "";
          assert.ok(validate(candidate), JSON.stringify(validate.errors));
          assert.equal(decodeProviderOutput(exported, candidate, schema).ok, false);
        }
      }
    }
  }
}
