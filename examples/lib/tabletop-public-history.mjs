import {
  Authority,
  ChangeBuilder,
  ROOT_ID,
  canonicalJson,
  createAllocator,
  decodeDocumentJson,
  defineDocumentSchema,
  fromTable,
  schemaValidator,
  toTable,
} from "ml-collab-codec";

const format = "lantern-table.public-history/1";
const rules = { id: "lantern-turn-order", version: "1" };
const maxLength = 64 * 1024;
const maxPlays = 256;
const suits = ["sun", "moon", "star"];
const leads = suits.slice(0, 2);
const suit = (choices) => ({ type: "string", enum: choices });
const component = (properties, children) => ({
  identity: children === undefined ? "stable" : "none",
  content: children ? { mode: "element", allowedTags: children } : { mode: "none" },
  props: {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  },
});

const schema = defineDocumentSchema({
  id: "lantern-table-public",
  version: "1",
  rootTag: "game",
  components: {
    game: component({ lead: suit(leads), label: { type: "string", maxLength: 120 } }, ["reveal"]),
    reveal: component({ suit: suit(suits) }),
  },
});
const schemaPin = { id: schema.id, version: schema.version };
const read = (table) => fromTable(table, schema.id, schema.version);
const author = (seq) => ({ replica: "portable-demo", seq });

function exact(value, keys) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
  );
}

function matches(input, expected) {
  if (Array.isArray(expected))
    return (
      Array.isArray(input) &&
      input.length === expected.length &&
      expected.every((value, index) => matches(input[index], value))
    );
  if (expected !== null && typeof expected === "object") {
    const keys = Object.keys(expected);
    return exact(input, keys) && keys.every((key) => matches(input[key], expected[key]));
  }
  return input === expected;
}

function publicTable(model) {
  if (model?.schemaId !== schema.id || model?.schemaVersion !== schema.version)
    throw new Error("Public document schema pin mismatch");
  const parsed = decodeDocumentJson(model, schema);
  if (!parsed.ok) throw new Error(`Invalid public document: ${parsed.diagnostics[0].path}`);
  return toTable(parsed.value, createAllocator());
}

function initial(snapshot) {
  const root = snapshot?.get(ROOT_ID);
  const table = snapshot?.get("table");
  if (root?.tag !== "game" || table?.tag !== "table" || table.children.length !== 0)
    throw new Error("Capture must start at the initial public table");
  return publicTable({
    schemaId: schema.id,
    schemaVersion: schema.version,
    root: { tag: "game", props: { lead: root.props.lead, label: table.props.label } },
  });
}

function append(table, revealedSuit, seq) {
  if (!suits.includes(revealedSuit)) throw new Error("Invalid public reveal");
  if (seq === 1 && revealedSuit !== table.get(ROOT_ID).props.lead)
    throw new Error("First public reveal violates the pinned rule");
  const change = new ChangeBuilder(table, author(seq));
  change.insertNode(ROOT_ID, seq - 1, {
    id: `public-play-${seq}`,
    tag: "reveal",
    props: { suit: revealedSuit },
  });
  return change.current();
}

/** Collect only the game fields approved for the portable public document. */
export function savePublicGame(snapshots) {
  let current = initial(snapshots[0]);
  const start = read(current);
  const plays = [];
  for (const snapshot of snapshots.slice(1)) {
    const liveTable = snapshot.get("table");
    if (
      liveTable?.tag !== "table" ||
      liveTable.props.label !== start.root.props.label ||
      snapshot.get(ROOT_ID)?.props.lead !== start.root.props.lead
    )
      throw new Error("Unsupported public setup change in this game fixture");
    const seen = liveTable.children.map((id) => {
      const row = snapshot.get(id);
      if (row?.tag !== "reveal") throw new Error("Invalid public table row");
      return row.props.suit;
    });
    if (
      seen.length < plays.length ||
      !plays.every((suit, i) => seen[i] === suit) ||
      seen.length > maxPlays
    )
      throw new Error("Invalid public play history");
    for (const suit of seen.slice(plays.length)) {
      plays.push(suit);
      current = append(current, suit, plays.length);
    }
  }
  return canonicalJson({ format, schema: schemaPin, rules, start, plays, current: read(current) });
}

/** Replay a local copy by its public revision number. */
export function openPublicGame(file) {
  if (typeof file !== "string" || file.length > maxLength)
    throw new Error("Public file size limit");
  const raw = JSON.parse(file);
  if (
    !exact(raw, ["format", "schema", "rules", "start", "plays", "current"]) ||
    raw.format !== format
  )
    throw new Error("Expected a portable public game file");
  if (!matches(raw.schema, schemaPin)) throw new Error("Public document schema pin mismatch");
  if (!matches(raw.rules, rules)) throw new Error("Public game rule pin mismatch");
  if (!Array.isArray(raw.plays) || raw.plays.length > maxPlays)
    throw new Error("Invalid public play history");
  const start = publicTable(raw.start);
  if (start.get(ROOT_ID).children.length !== 0 || !matches(raw.start, read(start)))
    throw new Error("Invalid public history starting document");
  const revisions = [start];
  for (const [i, suit] of raw.plays.entries()) revisions.push(append(revisions[i], suit, i + 1));
  if (!matches(raw.current, read(revisions.at(-1))))
    throw new Error("Public history does not reproduce the current document");
  const at = (revision) => {
    if (!Number.isSafeInteger(revision) || revision < 0 || revision >= revisions.length)
      throw new Error("Unknown public revision");
    return revisions[revision];
  };
  return {
    latest: revisions.length - 1,
    inspect: (revision) => read(at(revision)),
    createLocalCopy: (revision, documentId, historyEpoch) =>
      Authority.create(documentId, historyEpoch, at(revision), {
        schema,
        validators: [schemaValidator(schema)],
      }),
  };
}
