import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ROOT_ID } from "ml-collab-codec";
import { createGame } from "./private-tabletop.mjs";
import { join as joinLocal, submit } from "./lib/composition.mjs";
import { openPublicGame, savePublicGame } from "./lib/tabletop-public-history.mjs";

const source = createGame("sun");
const observed = [source.view("observer")];
for (const [actor, action, args, seq] of [
  ["dealer", "deal", {}, 1],
  ["alice", "play", { cardId: "card-a" }, 1],
  ["bob", "play", { cardId: "card-b" }, 1],
]) {
  const result = source.submitAction(actor, action, args, { replica: `live-${actor}`, seq });
  assert.equal(result.decision.receipt.outcome, "applied");
  observed.push(source.view("observer"));
}
const before = source.fullView();
const sourceRevision = source.authority.getRevision();
const dir = await mkdtemp(join(tmpdir(), "portable-tabletop-"));
try {
  const download = join(dir, "table.lantern.json");
  await writeFile(download, savePublicGame(observed), { mode: 0o600 });
  const bytes = await readFile(download, "utf8");
  for (const hidden of [
    "Amber Crown",
    "Silver Bell",
    "Hidden Lantern",
    "alice",
    "bob",
    "observer",
    "ledger",
    "card-a",
    "card-b",
    "card-extra",
    "live-dealer",
    "lantern-room",
    "epoch-1",
  ])
    assert.ok(!bytes.includes(hidden), hidden);
  const opened = openPublicGame(bytes);
  assert.equal(opened.latest, 2);
  assert.deepEqual(opened.inspect(0).root.props, { lead: "sun", label: "Lantern Table" });
  assert.deepEqual(opened.inspect(0).root.content, []);
  assert.deepEqual(
    opened.inspect(1).root.content.map(({ props }) => props.suit),
    ["sun"],
  );
  assert.deepEqual(
    opened.inspect(2).root.content.map(({ props }) => props.suit),
    ["sun", "moon"],
  );
  const branch = opened.createLocalCopy(1, "recipient-document", "recipient-epoch");
  assert.equal(branch.scope().documentId, "recipient-document");
  const newStart = opened.createLocalCopy(0, "new-table", "new-epoch");
  assert.equal(newStart.getTable().get(ROOT_ID).children.length, 0);
  const recipient = joinLocal(branch, "recipient");
  recipient.transact((builder) => builder.set(ROOT_ID, "label", "Recipient's table"));
  assert.equal(submit(branch, recipient).outcome, "applied");
  assert.equal(branch.getTable().get(ROOT_ID).props.label, "Recipient's table");
  assert.deepEqual(branch.getTable().get(ROOT_ID).children, ["public-play-1"]);
  assert.equal(opened.inspect(1).root.props.label, "Lantern Table");
  assert.equal(source.authority.getRevision(), sourceRevision);
  assert.deepEqual(source.fullView(), before);
  assert.equal(source.view("recipient").has("card-extra"), false);
  assert.equal(source.view("alice").has("card-extra"), true);

  const replace = (part, value) => JSON.stringify({ ...JSON.parse(bytes), [part]: value });
  assert.throws(
    () => openPublicGame(replace("schema", { id: "wrong", version: "1" })),
    /schema pin/,
  );
  assert.throws(
    () => openPublicGame(replace("rules", { id: "lantern-turn-order", version: "2" })),
    /rule pin/,
  );
  assert.throws(() => openPublicGame(replace("plays", ["moon"])), /pinned rule/);
  assert.throws(() => openPublicGame(replace("plays", ["sun"])), /current document/);
  assert.throws(
    () => openPublicGame(JSON.stringify(source.exportFor("alice"))),
    /public game file/,
  );
  assert.throws(() => opened.inspect(3), /Unknown public revision/);
} finally {
  await rm(dir, { recursive: true, force: true });
}
console.log("PORTABLE_TABLETOP_OK");
