import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  RestrictedAuthority,
  SequenceAllocator,
  captureBootstrap,
  createAllocator,
  defineDocumentSchema,
  importCheckpoint,
  joinClient,
  parseDocument,
  readParticipantView,
  schemaValidator,
  toTable,
} from "ml-collab-codec";

const text = { type: "string" };
const component = (properties, children) => ({
  identity: "stable",
  content: children ? { mode: "element", allowedTags: children } : { mode: "none" },
  props: {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  },
});
export const schema = defineDocumentSchema({
  id: "lantern-table",
  version: "1",
  rootTag: "game",
  components: {
    game: {
      ...component({ lead: { ...text, enum: ["sun", "moon"] } }, ["table", "hand"]),
      identity: "none",
    },
    table: component({ label: text }, ["reveal"]),
    hand: { ...component({ owner: text }, ["card"]), regionOwner: "owner" },
    card: component({ rank: text, suit: text }),
    reveal: component({ suit: text }),
  },
});
const actors = ["alice", "bob", "observer"];
const ranks = ["Amber Crown", "Silver Bell", "Hidden Lantern"];
const deck = [
  { id: "card-a", tag: "card", props: { rank: ranks[0], suit: "sun" } },
  { id: "card-b", tag: "card", props: { rank: ranks[1], suit: "moon" } },
  { id: "card-extra", tag: "card", props: { rank: ranks[2], suit: "star" } },
];
export function initialTable(lead) {
  const model = parseDocument(
    `<game lead="${lead}"><table id="table" label="Lantern Table" /><hand id="a" owner="alice" /><hand id="b" owner="bob" /></game>`,
    schema,
  );
  if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
  return toTable(model.value, createAllocator());
}

export function gameRules(lead) {
  return {
    deal(table, principal, _args, builder) {
      if (principal !== "dealer" || table.has("card-a")) return false;
      builder.insertNode("a", 0, deck[0]);
      builder.insertNode("b", 0, deck[1]);
      builder.insertNode("a", 1, deck[2]);
      return true;
    },
    play(table, principal, { cardId }, builder) {
      const card = typeof cardId === "string" ? table.get(cardId) : undefined;
      if (card?.tag !== "card" || table.get(card.parentId)?.props.owner !== principal) return false;
      const revealed = table.get("table")?.children.length;
      if (revealed === undefined || (revealed === 0 && card.props.suit !== lead)) return false;
      builder.insertNode("table", revealed, {
        id: `reveal-${card.id}`,
        tag: "reveal",
        props: { suit: card.props.suit },
      });
      builder.deleteNode(card.id);
      return true;
    },
  };
}

export function createGame(lead = "sun") {
  const game = new RestrictedAuthority(schema, "lantern-room", "epoch-1", initialTable(lead), [
    schemaValidator(schema),
  ]);
  for (const [name, rule] of Object.entries(gameRules(lead))) game.registerAction(name, rule);
  game.registerAction("invalid", (table, principal, { cardId }, builder) => {
    const card = typeof cardId === "string" ? table.get(cardId) : undefined;
    if (card?.tag !== "card" || table.get(card.parentId)?.props.owner !== principal) return false;
    builder.set(card.id, "rank", 7);
    return true;
  });
  return game;
}
export function reconnect(game, actor, replica) {
  const bootstrap = captureBootstrap(game.authority, schema, {
    principal: actor,
    table: game.view(actor),
  });
  assert.equal(bootstrap.scope.kind, "restricted");
  assert(!Object.hasOwn(bootstrap, "ledger") && !Object.hasOwn(bootstrap, "transitions"));
  return joinClient({ actor, allocator: SequenceAllocator.ephemeral(replica), bootstrap, schema });
}
const cards = (table) =>
  [...table.values()]
    .filter(({ tag }) => tag === "card")
    .map(({ id }) => id)
    .sort();
function sameViews(game, clients) {
  for (const [actor, client] of clients) {
    assert.equal(client.getStatus().confirmedRevision, game.authority.getRevision());
    assert.deepEqual([...client.getSnapshot().table].sort(), [...game.view(actor)].sort());
  }
}
export function runGame(lead) {
  const game = createGame(lead);
  const clients = new Map(
    actors.map((actor) => [actor, reconnect(game, actor, `client-${actor}`)]),
  );
  const deliver = (result) => {
    for (const [actor, client] of clients) {
      const events = result.eventsFor(actor);
      const bytes = JSON.stringify(events);
      const forbidden =
        actor === "alice" ? [ranks[1]] : actor === "bob" ? [ranks[0], ranks[2]] : ranks;
      for (const rank of forbidden) assert(!bytes.includes(rank));
      client.receive(events);
    }
    sameViews(game, clients);
    return result.decision.receipt;
  };
  const act = (actor, name, params, seq) =>
    deliver(game.submitAction(actor, name, params, { replica: `action-${actor}`, seq }));
  assert.equal(act("dealer", "deal", {}, 1).outcome, "applied");
  assert.deepEqual(
    [...clients.values()].map((client) => cards(client.getSnapshot().table)),
    [["card-a", "card-extra"], ["card-b"], []],
  );
  assert.equal(act("bob", "play", { cardId: "card-a" }, 1).outcome, "rejected");
  assert.equal(act("alice", "invalid", { cardId: "card-a" }, 1).outcome, "rejected");
  assert.equal(game.authority.getRevision(), 1);
  const [actor, cardId] = lead === "sun" ? ["alice", "card-a"] : ["bob", "card-b"];
  assert.equal(act(actor, "play", { cardId }, 2).outcome, "applied");
  for (const client of clients.values()) {
    const view = client.getSnapshot().table;
    assert(!view.has(cardId));
    assert.deepEqual(view.get(`reveal-${cardId}`).props, { suit: lead });
  }
  assert(game.fullView().has("card-extra"));
  assert(!clients.get("observer").getSnapshot().table.has("card-extra"));
  for (const who of ["alice", "observer"])
    clients.set(who, reconnect(game, who, `reopened-${who}`));
  const alice = clients.get("alice");
  alice.transact((builder) => builder.set("table", "label", "Lantern Table at Dusk"));
  assert.equal(deliver(game.submit(alice.nextRequest(), { actor: "alice" })).outcome, "applied");
  return game;
}

async function saveViews(game) {
  const directory = await mkdtemp(join(tmpdir(), "lantern-views-"));
  const original = game.fullView();
  const room = game.authority.scope();
  try {
    for (const principal of ["alice", "observer"]) {
      const path = join(directory, `${principal}.participant.json`);
      const saved = game.saveParticipantView(principal);
      await writeFile(path, JSON.stringify(saved));
      const file = JSON.parse(await readFile(path, "utf8"));
      const opened = readParticipantView(file, schema, { ...room, principal });
      assert.equal(opened.partial, true);
      assert.deepEqual([...opened.table].sort(), [...game.view(principal)].sort());
      const bytes = JSON.stringify(file);
      for (const rank of principal === "observer" ? ranks : [ranks[1]])
        assert(!bytes.includes(rank));
      assert.throws(() => importCheckpoint(file, schema), /snapshot format/);
      assert.throws(
        () => readParticipantView(file, schema, { ...room, principal: "bob" }),
        /different participant/,
      );
      assert.throws(
        () => readParticipantView(file, schema, { ...room, historyEpoch: "another", principal }),
        /different document or history/,
      );
      assert.throws(
        () => readParticipantView({ ...file, partial: false }, schema, { ...room, principal }),
        /marked partial/,
      );
      assert.throws(
        () => readParticipantView(file, { ...schema, version: "2" }, { ...room, principal }),
        /schema differs/,
      );
    }
    assert.equal(game.fullView(), original);
    assert.equal(game.fullView().get("card-b").props.rank, ranks[1]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await saveViews(runGame("sun"));
  runGame("moon");
  console.log("EXAMPLE_OK");
}
