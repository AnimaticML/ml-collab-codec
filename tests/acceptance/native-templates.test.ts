import { expect, test } from "bun:test";
import { ensureFreshBuild, root } from "../support/built.ts";

function run(scenario: string): void {
  ensureFreshBuild();
  const result = Bun.spawnSync(["node", "examples/native-templates.mjs", scenario], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  expect(result.stderr.toString()).toBe("");
  expect(result.exitCode).toBe(0);
  expect(result.stdout.toString()).toContain("NATIVE_TEMPLATES_OK");
}

test("C21 Native text-bearing templates persist after incremental filling", () =>
  run("participant"));
test("C22 Inline inference is order independent and rename is undoable", () => run("participant"));
test("C23 Keyed cards preserve identity, fragments and reference ownership", () => run("cards"));
test("C24 Semantic planning is atomic, guarded, authorized and reversible", () => run("schedule"));
test("C25 Incremental evaluation matches a full rebuild", () => run("incremental"));

test("C22 A rename rejects stale occurrence ownership", () => run("renameOwnership"));
test("C23 Inactive object contracts do not require nested inputs", () =>
  run("conditionalRequirements"));
test("C23 Empty repeats validate scope before evaluating items", () => run("emptyRepeatScope"));

test("C23 Conditional defaults respect the selected variant", () => run("conditionalDefaults"));

test("C22 Nested renames migrate object defaults and undo restores them", () =>
  run("renameDefaults"));
test("C23 Unused definitions validate fixed fragments and bindings", () => run("unusedBindings"));

test("C22 Nested renames preserve object-valued conditions and undo restores them", () =>
  run("renameConditions"));
test("C23 Pruning nested defaults can activate other defaults", () => run("defaultsAfterPruning"));
test("C23 Oscillating conditional defaults retain removal-only behavior", () =>
  run("cyclicDefaults"));

test("C22 Nested renames preserve object const and enum constraints", () =>
  run("renameSchemaLiterals"));
