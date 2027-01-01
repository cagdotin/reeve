// @effect-diagnostics nodeBuiltinImport:off -- This fixture runs the real limiter as a child of a Vitest worker.
import { spawnSync } from "node:child_process";
import path from "node:path";

import { expect, it } from "vitest";

const heavy = path.resolve(import.meta.dirname, "../../../../../scripts/heavy.ts");

it("runs a limited command inside the slot its own test run holds", () => {
  const { stdout } = spawnSync(
    process.execPath,
    [heavy, process.execPath, "-e", "console.log('nested ran')"],
    { encoding: "utf-8" },
  );

  expect(stdout).toBe("nested ran\n");
});
