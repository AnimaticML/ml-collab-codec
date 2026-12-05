import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { unseal } from "./envelope.mjs";

const [playwright, wrapper, input] = process.argv.slice(2);
if (!playwright || !wrapper || !input)
  throw new Error(
    "Usage: node examples/encrypted-docong/check-browser.mjs PLAYWRIGHT_MODULE OFFLINE_CHROMIUM_WRAPPER HTML",
  );
const { chromium } = await import(pathToFileURL(playwright).href);
const password = "offline test passphrase";
const originalText = "North & South <review>.";
const editedText = "North & West <review> 🙂.";
const extract = (html) => {
  const envelope =
    /<script id="encrypted-document" type="application\/json">([^<]*)<\/script>/.exec(html)?.[1];
  assert.ok(envelope, "one inert payload");
  return envelope;
};
const originalHtml = await readFile(input, "utf8");
assert.ok(!originalHtml.includes(password) && !originalHtml.includes("North &amp; South"));
const envelope = extract(originalHtml);
const originalSource = await unseal(envelope, password);
const [header, ciphertext] = JSON.parse(envelope);
const tampered = JSON.stringify([
  header,
  (ciphertext[0] === "A" ? "B" : "A") + ciphertext.slice(1),
]);
const tamperedFile = join(dirname(input), "tampered.html");
await writeFile(tamperedFile, originalHtml.replace(envelope, tampered), { mode: 0o600 });

const browser = await chromium.launch({
  executablePath: wrapper,
  headless: true,
  args: ["--disable-crashpad-for-testing"],
});
const attempted = [];
const errors = [];
async function load(path) {
  const context = await browser.newContext({ acceptDownloads: true, offline: true });
  const page = await context.newPage();
  const local = pathToFileURL(path).href;
  page.on("request", (request) => {
    if (request.url() !== local) attempted.push(request.url());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(local);
  assert.equal(await page.locator("[src], link[href]").count(), 0);
  assert.equal(await page.locator("#editor").isVisible(), false);
  return { context, page };
}

async function unlock(page, passphrase) {
  await page.locator("#passphrase").fill(passphrase);
  await page.getByRole("button", { name: "Unlock" }).click();
}

async function refused(page) {
  await page.getByText("Could not unlock this document", { exact: false }).waitFor();
  assert.equal(await page.locator("#text").inputValue(), "");
  assert.equal(await page.locator("#save").isVisible(), false);
}

async function save(page, filename) {
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download encrypted copy" }).click();
  const file = await download;
  assert.equal(file.suggestedFilename(), "offline-document.html");
  await file.saveAs(filename);
  const html = await readFile(filename, "utf8");
  assert.ok(!html.includes(password) && !html.includes("North & West"));
  return extract(html);
}

try {
  const { context, page } = await load(input);
  const started = Date.now();
  await unlock(page, "wrong passphrase");
  await refused(page);
  await unlock(page, password);
  await page.getByText("Document unlocked").waitFor();
  const elapsed = Date.now() - started;
  assert.equal(await page.locator("#text").inputValue(), originalText);
  assert.equal(await page.locator("review").count(), 0);
  await page.locator("#text").fill(editedText);
  const editedFile = join(dirname(input), "edited.html");
  const first = await save(page, editedFile);
  const second = await save(page, join(dirname(input), "second-export.html"));
  const [a, b] = [first, second].map((file) => JSON.parse(JSON.parse(file)[0]));
  assert.notEqual(a[2], b[2], "fresh salt");
  assert.notEqual(a[3], b[3], "fresh IV");
  const edited = await unseal(first, password);
  const other = await unseal(second, password);
  assert.equal(edited, other);
  const normalize = (source) => source.trim().replace(/>\s+</g, "><");
  assert.equal(
    normalize(edited),
    normalize(originalSource.replace("South &lt;review&gt;.", "West &lt;review&gt; 🙂.")),
    "only the intended native text changed, including stable IDs",
  );
  const storage = await page.evaluate(async () => ({
    local: globalThis.localStorage.length,
    session: globalThis.sessionStorage.length,
    db: (await globalThis.indexedDB.databases()).length,
    caches: globalThis.caches ? (await globalThis.caches.keys()).length : 0,
  }));
  assert.deepEqual(storage, { local: 0, session: 0, db: 0, caches: 0 });
  await context.close();

  for (const [file, expected] of [
    [input, originalText],
    [editedFile, editedText],
  ]) {
    const fresh = await load(file);
    await unlock(fresh.page, password);
    await fresh.page.getByText("Document unlocked").waitFor();
    assert.equal(await fresh.page.locator("#text").inputValue(), expected);
    await fresh.context.close();
  }

  const tamper = await load(tamperedFile);
  await unlock(tamper.page, password);
  await refused(tamper.page);
  await tamper.context.close();
  assert.deepEqual(errors, []);
  assert.deepEqual(attempted, []);
  console.log(
    `OFFLINE_DOCONG_OK Chromium ${browser.version()}, wrong and correct unlocks ${elapsed} ms, 0 outbound page requests`,
  );
} finally {
  await browser.close();
}
