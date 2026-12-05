import { expect, test } from "bun:test";
import { ensureFreshBuild, root } from "../support/built.ts";

test("R32 Private tabletop clients reconnect and save only partial views", () => {
  ensureFreshBuild();
  const result = Bun.spawnSync(["node", "examples/private-tabletop.mjs"], { cwd: root });
  expect(result.stderr.toString()).toBe("");
  expect(result.stdout.toString()).toContain("EXAMPLE_OK");
  expect(result.exitCode).toBe(0);
});

test("MR40 Private tabletop checkpoint continues the same authorized room", () => {
  ensureFreshBuild();
  const result = Bun.spawnSync(["bun", "tests/fixtures/private-tabletop-restart.mjs"], {
    cwd: root,
  });
  expect(result.stderr.toString()).toBe("");
  expect(result.stdout.toString()).toContain("PRIVATE_RESTART_OK");
  expect(result.exitCode).toBe(0);
});

test("R32 A public tabletop download replays without private data and branches locally", () => {
  ensureFreshBuild();
  const result = Bun.spawnSync(["node", "examples/portable-tabletop.mjs"], { cwd: root });
  expect(result.stderr.toString()).toBe("");
  expect(result.stdout.toString()).toContain("PORTABLE_TABLETOP_OK");
  expect(result.exitCode).toBe(0);
});
