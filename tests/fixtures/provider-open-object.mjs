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

for (const extra of [true, undefined, false]) {
  const schema = defineDocumentSchema({
    id: "open-object",
    version: "1",
    rootTag: "report",
    components: {
      report: {
        identity: "none",
        content: { mode: "none" },
        props: {
          type: "object",
          additionalProperties: false,
          required: ["metadata"],
          properties: {
            metadata: {
              type: "object",
              properties: { label: { type: "string" } },
              ...(extra === undefined ? {} : { additionalProperties: extra }),
            },
          },
        },
      },
    },
  });
  const model = (props) => ({
    schemaId: schema.id,
    schemaVersion: schema.version,
    root: { tag: "report", props },
  });
  const props = { metadata: { label: "Quarterly" } };
  const extraProps = { metadata: { ...props.metadata, region: "North", count: 2 } };
  assert.equal(decodeDocumentJson(model(extraProps), schema).ok, extra !== false);
  for (const provider of ["openai", "anthropic", "gemini"]) {
    const exports = [
      exportComponentProperties(schema, "report", provider),
      exportDocument(schema, provider, "nativeTree"),
      exportDocument(schema, provider, "rowProjection"),
    ];
    for (const exported of exports) {
      assert.equal(
        exported.incompatibilities.some((message) =>
          /metadata.*untyped dynamic keys/.test(message),
        ),
        extra !== false,
      );
      const input = (properties) =>
        exported.scope === "document" ? model(properties) : properties;
      const validate = new Ajv2020({ strict: false }).compile(exported.requestSchema);
      const wire = encodeProviderOutput(exported, input(props), schema);
      assert.ok(validate(wire), JSON.stringify(validate.errors));
      const decoded = decodeProviderOutput(exported, wire, schema);
      assert.equal(decoded.ok, true);
      if (exported.scope === "document") assert.deepEqual(decoded.value.root.props, props);
      else assert.deepEqual(decoded.value, props);
      assert.throws(
        () => encodeProviderOutput(exported, input(extraProps), schema),
        (error) =>
          error.diagnostics?.some(
            ({ code, path }) =>
              code === "capabilityUnsupported" && path.endsWith(".metadata.region"),
          ),
      );
    }
  }
}
