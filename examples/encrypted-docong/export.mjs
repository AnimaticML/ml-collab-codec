import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { seal } from "./envelope.mjs";
import { pageHtml } from "./page.mjs";

const revision = "a129c3dcea41e6d23fa0985e2c3b9685b790ec67";
const [docong, fflate, sourcePath, outputPath] = process.argv.slice(2);
if (!docong || !fflate || !sourcePath || !outputPath)
  throw new Error(
    "Usage: bun examples/encrypted-docong/export.mjs DOCONG_CHECKOUT FFLATE_BROWSER_MODULE INPUT OUTPUT",
  );
const pinned = execFileSync("git", ["-C", docong, "rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
const status = execFileSync(
  "git",
  ["-C", docong, "status", "--porcelain", "--untracked-files=no"],
  { encoding: "utf8" },
);
if (pinned !== revision || status !== "")
  throw new Error(`Use a clean Docong checkout at ${revision}`);

const aliases = new Map([
  ["docong-native", join(resolve(docong), "src/document/native-document.ts")],
  ["docong-session", join(resolve(docong), "src/document/current-format-session.ts")],
  ["ml-collab-codec", resolve(import.meta.dirname, "../../dist/index.js")],
  ["fflate", resolve(fflate)],
]);
const plugin = {
  name: "pinned offline reader",
  setup(build) {
    build.onResolve(
      { filter: /^(docong-native|docong-session|ml-collab-codec|fflate)$/ },
      ({ path }) => ({
        path: aliases.get(path),
      }),
    );
  },
};
async function bundle(name, target) {
  const result = await globalThis.Bun.build({
    entrypoints: [join(import.meta.dirname, name)],
    target,
    minify: true,
    plugins: [plugin],
  });
  if (!result.success || result.outputs.length !== 1) throw new Error("Offline bundling failed");
  return result.outputs[0].text();
}

const source = readFileSync(sourcePath, "utf8");
const working = mkdtempSync(join(tmpdir(), "offline-docong-"));
try {
  const native = join(working, "native.mjs");
  writeFileSync(native, await bundle("native.mjs", "bun"), { mode: 0o600 });
  const { openSample } = await import(native);
  openSample(source);
} catch (error) {
  throw new Error(`Cannot open the prototype sample: ${error.message}`);
} finally {
  rmSync(working, { recursive: true });
}
const passphrase = readFileSync(0, "utf8").replace(/\r?\n$/, "");
// Keep the trusted bundle inside its script element, including closing tags in JS strings.
const program = (await bundle("reader.mjs", "browser")).replace(
  /<(?:\/?script|!--)/gi,
  (match) => `\\x3c${match.slice(1)}`,
);
const html = await pageHtml(program, await seal(source, passphrase));
writeFileSync(outputPath, html, { encoding: "utf8", flag: "wx", mode: 0o600 });
