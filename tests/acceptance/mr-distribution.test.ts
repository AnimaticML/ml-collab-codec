import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { root } from "../support/built.ts";

function run(cwd: string, command: string, args: string[], timeout = 30_000): string {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout,
    killSignal: "SIGKILL",
  });
  if (result.error !== undefined || result.status !== 0) {
    const reason = result.error?.message ?? `exit ${result.status ?? result.signal}`;
    throw new Error(
      `${command} ${args.join(" ")} in ${cwd}: ${reason}
${result.stdout ?? ""}${result.stderr ?? ""}`,
    );
  }
  return result.stdout;
}

/** `major.minor.patch` ≥ the lower bound of a `>=x.y[.z]` range. */
function satisfies(version: string, range: string): boolean {
  const want = range.replace(">=", "").split(".").map(Number);
  const have = version.replace(/^v/, "").split(".").map(Number);
  for (let i = 0; i < 3; i += 1) {
    const [h, w] = [have[i] ?? 0, want[i] ?? 0];
    if (h !== w) return h > w;
  }
  return true;
}

function build(lib: string): void {
  run(lib, "bun", ["install", "--frozen-lockfile"], 60_000);
  run(lib, "bun", ["run", "build"]);
}

function pack(lib: string): string {
  const sha = run(lib, "git", ["rev-parse", "HEAD"]).trim();
  const archive = `ml-collab-codec-${sha}.tgz`;
  run(lib, "bun", ["pm", "pack", "--filename", archive]);
  return join(lib, archive);
}

function install(consumer: string, archive: string): void {
  writeFileSync(
    join(consumer, "package.json"),
    JSON.stringify({
      name: "consumer",
      private: true,
      type: "module",
      dependencies: { "ml-collab-codec": `file:${relative(consumer, archive)}` },
    }),
  );
  run(consumer, "bun", ["install"], 25_000);
  const modules = join(consumer, "node_modules");
  expect(
    readdirSync(modules)
      .filter((name) => !name.startsWith("."))
      .sort(),
  ).toEqual(["@cfworker", "ml-collab-codec"]);
  expect(readdirSync(join(modules, "@cfworker"))).toEqual(["json-schema"]);
}

function verifyUpgrade(lib: string, consumer: string, version: string): void {
  writeFileSync(
    join(consumer, "build-marker.mjs"),
    'import * as codec from "ml-collab-codec";\nconsole.log(codec.mr41BuildMarker ?? "original");\n',
  );
  expect(run(consumer, "node", ["build-marker.mjs"]).trim()).toBe("original");

  // Advance the test checkout without changing the package version.
  appendFileSync(join(lib, "src/index.ts"), '\nexport const mr41BuildMarker = "updated";\n');
  run(lib, "git", [
    "-c",
    "user.name=MR41 Fixture",
    "-c",
    "user.email=mr41@example.invalid",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "--quiet",
    "--only",
    "-m",
    "Advance test build",
    "--",
    "src/index.ts",
  ]);
  build(lib);
  expect(existsSync(join(consumer, "node_modules", "ml-collab-codec"))).toBe(true);
  expect(existsSync(join(consumer, "bun.lock")) || existsSync(join(consumer, "bun.lockb"))).toBe(
    true,
  );

  install(consumer, pack(lib));
  const manifest = JSON.parse(
    readFileSync(join(consumer, "node_modules", "ml-collab-codec", "package.json"), "utf8"),
  ) as { version: string };
  expect(manifest.version).toBe(version);
  expect(run(consumer, "node", ["build-marker.mjs"]).trim()).toBe("updated");
  expect(run(consumer, "bun", ["build-marker.mjs"]).trim()).toBe("updated");
}

describe("MR41 clean pinned-Git consumer", () => {
  test("MR41 A separate consumer installs and upgrades pinned builds", () => {
    const work = mkdtempSync(join(tmpdir(), "ml-collab-git-"));
    try {
      // The documented recipe: clone, install from the lockfile, build, and pack.
      const sha = run(root, "git", ["rev-parse", "HEAD"]).trim();
      const lib = join(work, "ml-collab-codec");
      run(work, "git", ["clone", "--quiet", "--no-local", root, lib]);
      run(lib, "git", ["checkout", "--quiet", sha]);
      expect(existsSync(join(lib, "dist"))).toBe(false);
      expect(existsSync(join(lib, "node_modules"))).toBe(false);
      build(lib);
      const manifest = JSON.parse(readFileSync(join(lib, "package.json"), "utf8")) as {
        exports: { ".": { import: string; types: string } };
        engines: { node: string; bun: string };
        version: string;
      };
      for (const target of Object.values(manifest.exports["."]))
        expect({ target, exists: existsSync(join(lib, target)) }).toEqual({ target, exists: true });
      // Version claims match the runtimes this suite actually executes.
      expect(satisfies(run(root, "node", ["--version"]).trim(), manifest.engines.node)).toBe(true);
      expect(satisfies(Bun.version, manifest.engines.bun)).toBe(true);
      const consumer = join(work, "consumer");
      cpSync(resolve(root, "tests/fixtures/consumer-types"), consumer, { recursive: true });
      install(consumer, pack(lib));
      const script = readFileSync(
        resolve(root, "tests/fixtures/consumer-check.mjs"),
        "utf8",
      ).replace('"../../dist/index.js"', '"ml-collab-codec"');
      writeFileSync(join(consumer, "check.mjs"), script);
      expect(run(consumer, "node", ["check.mjs"]).trim()).toBe("CONSUMER_CHECK_OK");
      expect(run(consumer, "bun", ["check.mjs"]).trim()).toBe("CONSUMER_CHECK_OK");
      // The type consumer resolves the package's declared `types` export (no path mapping).
      const tsconfig = JSON.parse(readFileSync(join(consumer, "tsconfig.json"), "utf8")) as {
        compilerOptions: Record<string, unknown>;
      };
      delete tsconfig.compilerOptions["paths"];
      writeFileSync(join(consumer, "tsconfig.json"), JSON.stringify(tsconfig));
      run(consumer, resolve(root, "node_modules/.bin/tsc"), ["-p", "tsconfig.json"]);
      verifyUpgrade(lib, consumer, manifest.version);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }, 120_000);
});
