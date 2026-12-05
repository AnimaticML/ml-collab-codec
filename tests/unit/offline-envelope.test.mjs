import assert from "node:assert/strict";
import { test } from "bun:test";
import {
  maxEnvelopeChars,
  maxSourceBytes,
  seal,
  unseal,
} from "../../examples/encrypted-docong/envelope.mjs";
import { pageHtml } from "../../examples/encrypted-docong/page.mjs";

test("The prototype envelope round-trips data and authenticates its metadata and ciphertext", async () => {
  const input = "Private synthetic source <review> & text 🌱.";
  const passphrase = "a test-only passphrase";
  const file = await seal(input, passphrase);
  const copy = await seal(input, passphrase);
  assert.equal(await unseal(file, passphrase), input);
  assert.equal(await unseal(copy, passphrase), input);
  assert.ok(!file.includes(input) && !file.includes(passphrase));
  const [header, ciphertext] = JSON.parse(file);
  const otherHeader = JSON.parse(copy)[0];
  const pieces = JSON.parse(header);
  const otherPieces = JSON.parse(otherHeader);
  assert.notEqual(pieces[2], otherPieces[2]);
  assert.notEqual(pieces[3], otherPieces[3]);
  await assert.rejects(unseal(file, "incorrect"));
  await assert.rejects(unseal(JSON.stringify([otherHeader, ciphertext]), passphrase));
  await assert.rejects(
    unseal(
      JSON.stringify([header, (ciphertext[0] === "A" ? "B" : "A") + ciphertext.slice(1)]),
      passphrase,
    ),
  );
  pieces[1] = 900_000;
  await assert.rejects(
    unseal(JSON.stringify([JSON.stringify(pieces), ciphertext]), passphrase),
    /Unsupported/,
  );
  await assert.rejects(unseal("x".repeat(maxEnvelopeChars + 1), passphrase), /size limit/);
  await assert.rejects(seal("x".repeat(maxSourceBytes + 1), passphrase), /size limit/);
});

test("The HTML emits inert data and restricts script execution to the trusted reader", async () => {
  const html = await pageHtml("void 0;", '["synthetic","data"]');
  assert.match(html, /script-src 'sha256-[^']+'; connect-src 'none'/);
  assert.match(html, /type="application\/json">\["synthetic","data"\]<\/script>/);
  await assert.rejects(pageHtml('"</script>"', "[]"));
  await assert.rejects(pageHtml("void 0;", '["<"]'));
});
