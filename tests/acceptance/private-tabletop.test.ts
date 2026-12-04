import { expect, test } from "bun:test";
import { ensureFreshBuild, root } from "../support/built.ts";

test("R32 Private tabletop clients reconnect and save only partial views", () => {
  ensureFreshBuild();
  const result = Bun.spawnSync(["node", "examples/private-tabletop.mjs"], { cwd: root });
  expect(result.stderr.toString()).toBe("");
  expect(result.stdout.toString()).toContain("EXAMPLE_OK");
  expect(result.exitCode).toBe(0);
});
