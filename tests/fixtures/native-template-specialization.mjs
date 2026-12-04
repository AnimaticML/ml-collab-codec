import assert from "node:assert/strict";
import {
  Authority,
  compositionComponents,
  compositionValidator,
  createAllocator,
  decodeDocumentJson,
  defineDocumentSchema,
  fromTable,
  parsePinnedSource,
  projectComposition,
  serializePinnedSource,
  toTable,
} from "ml-collab-codec";
import { component, join, object, submit, value } from "../../examples/lib/composition.mjs";

const schema = defineDocumentSchema({
  id: "report-fixture",
  version: "1",
  rootTag: "reports",
  components: {
    ...compositionComponents,
    reports: component(object(), ["compositionDefinition", "compositionOccurrence"]),
  },
});

const string = { type: "string" };
const when = (path, equals) => ({ path, equals });
const field = (path, contract, extra = {}) => ({
  id: `report-${path}`,
  tag: "compositionField",
  props: { scope: "report", path, contract, ...extra },
});
const bind = (target, property) => ({ target, property });
const layoutFragment = (id, tag) => [{ id, tag, props: {}, content: [tag] }];

function published(version, defaultLayout) {
  return {
    id: "report-definition",
    tag: "compositionDefinition",
    props: {
      version,
      fragment: [
        {
          id: "report",
          tag: "report",
          props: {},
          content: [
            { id: "title", tag: "heading", props: {} },
            { id: "body", tag: "body", props: {} },
          ],
        },
      ],
    },
    content: [
      field("layout", { ...string, enum: ["summary", "detailed"], default: defaultLayout }),
      field("unitSystem", { ...string, enum: ["metric", "imperial"], default: "imperial" }),
      field("title", { ...string, minLength: 1 }, { ...bind("title", "text"), required: true }),
      field(
        "date",
        { ...string, pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
        {
          ...bind("report", "date"),
          required: true,
        },
      ),
      ...[
        ["summary", "summary-block", "summary"],
        ["detailed", "detail-block", "appendix"],
      ].map(([layout, id, tag]) =>
        field(
          `${layout}Body`,
          { type: "array", default: layoutFragment(id, tag) },
          {
            ...bind("body", "$content"),
            when: when("layout", layout),
          },
        ),
      ),
      field(
        "metricUnit",
        { ...string, enum: ["m", "km"], default: "m" },
        {
          ...bind("report", "unit"),
          when: when("unitSystem", "metric"),
        },
      ),
      field(
        "imperialUnit",
        { ...string, enum: ["ft", "mi"], default: "ft" },
        {
          ...bind("report", "unit"),
          when: when("unitSystem", "imperial"),
        },
      ),
    ],
  };
}

function occurrence(definition, id, values) {
  return {
    id,
    tag: "compositionOccurrence",
    props: {
      definition: definition.id,
      version: definition.props.version,
      scope: "report",
      values,
    },
  };
}

function tableFor(...content) {
  return toTable(
    value(
      decodeDocumentJson(
        {
          schemaId: schema.id,
          schemaVersion: schema.version,
          root: { id: "reports", tag: "reports", props: {}, content },
        },
        schema,
      ),
    ),
    createAllocator(),
  );
}

const save = (table) => serializePinnedSource(fromTable(table, schema.id, schema.version), schema);
const open = (file) => toTable(value(parsePinnedSource(file, () => schema)), createAllocator());
const project = (table, id) => projectComposition(table, id)[0];

function derive(definition, decisions) {
  const residual = structuredClone(definition);
  for (const [path, answer] of Object.entries(decisions)) {
    const member = residual.content.find(({ props }) => props.path === path);
    assert.ok(member && ["layout", "unitSystem"].includes(path), `Unsupported decision ${path}`);
    const contract = member.props.contract;
    if (
      !contract.enum.includes(answer) ||
      (contract.const !== undefined && answer !== contract.const)
    )
      throw new Error(`Incompatible decision for ${path}`);
    member.props.contract = { ...contract, const: answer, default: answer };
    residual.content = residual.content.filter(
      ({ props }) => props.when?.path !== path || props.when.equals === answer,
    );
  }
  return residual;
}

function fillOneInstance(source) {
  const original = tableFor(
    source,
    occurrence(source, "first", {}),
    occurrence(source, "second", {}),
  );
  const authority = Authority.create("report", "epoch", original, {
    validators: [compositionValidator()],
  });
  const editor = join(authority, "editor");
  editor.transact((b) => b.set("first", ["values", "title"], "Draft"));
  assert.equal(submit(authority, editor).outcome, "applied");
  const reopened = open(save(authority.getTable()));
  assert.equal(project(reopened, "first").values.title, "Draft");
  assert.deepEqual(project(reopened, "first").missing, ["date"]);
  assert.deepEqual(project(reopened, "second").missing, ["date", "title"]);
  assert.deepEqual(reopened.get(source.id).props, original.get(source.id).props);
}

function residualInstances(source) {
  const decisions = { layout: "detailed", unitSystem: "metric" };
  const together = derive(source, decisions);
  const staged = derive(derive(source, { layout: decisions.layout }), {
    unitSystem: decisions.unitSystem,
  });
  const opposite = derive(derive(source, { unitSystem: decisions.unitSystem }), {
    layout: decisions.layout,
  });
  assert.deepEqual(together, staged);
  assert.deepEqual(together, opposite);
  assert.throws(() => derive(together, { layout: "summary" }), /Incompatible decision for layout/);

  const artifact = save(tableFor(together));
  const reopened = open(artifact);
  const stored = fromTable(reopened, schema.id, schema.version).root.content[0];
  assert.equal(stored.id, together.id);
  assert.equal(stored.props.version, "1");
  const table = tableFor(
    stored,
    occurrence(stored, "first", { title: "North", date: "2026-11-08" }),
    occurrence(stored, "second", { title: "South", date: "2026-12-04", metricUnit: "km" }),
  );
  for (const [id, title, date, unit] of [
    ["first", "North", "2026-11-08", "m"],
    ["second", "South", "2026-12-04", "km"],
  ]) {
    const result = project(table, id);
    assert.deepEqual(result.missing, []);
    assert.equal(result.values.layout, "detailed");
    assert.equal(result.values.unitSystem, "metric");
    assert.equal(result.content[0].id, "report");
    assert.deepEqual(result.content[0].props, { date, unit });
    assert.equal(result.content[0].content[0].props.text, title);
    assert.equal(result.content[0].content[1].content[0].id, "detail-block");
  }
  for (const values of [{ metricUnit: "ft" }, { layout: "summary" }, { date: "Tomorrow" }]) {
    const invalid = tableFor(stored, occurrence(stored, "invalid", values));
    assert.match(
      compositionValidator()(invalid, [], invalid),
      new RegExp(`^invalid[.]${Object.keys(values)[0]}:`),
    );
  }
  const later = published("2", "summary");
  later.props.fragment[0].props.edition = "updated";
  const newPublication = tableFor(later, occurrence(later, "later", {}));
  assert.equal(project(newPublication, "later").content[0].props.edition, "updated");
  assert.deepEqual(open(artifact).get(stored.id).props, reopened.get(stored.id).props);
  assert.equal(project(table, "first").content[0].props.edition, undefined);
}

const source = published("1", "summary");
fillOneInstance(source);
residualInstances(source);
console.log("NATIVE_TEMPLATES_OK");
