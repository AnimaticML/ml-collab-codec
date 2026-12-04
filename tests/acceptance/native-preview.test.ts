import { expect, test } from "bun:test";
import { planSemanticAction, previewCompositionImpact } from "../../src/index.ts";
import { listDoc } from "../support/docs.ts";

test("C23 Composition impact requires an existing definition", () => {
  const table = listDoc({});
  const plan = planSemanticAction(
    table,
    "example",
    [{ node: "missing" }],
    { rule: "noop", apply: () => {} },
    [],
  );
  expect(() => previewCompositionImpact(table, "missing", plan)).toThrow("unknown definition");
});
