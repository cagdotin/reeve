import { expect, it } from "@effect/vitest";

import { testsAmong } from "../../../scripts/affected.ts";

it("a commit runs only the test files it edits, those of the fence apart", () => {
  expect(
    testsAmong([
      "packages/engine/src/index.ts",
      "packages/engine/test/rules.test.ts",
      "packages/e2e/test/pane.e2e.ts",
      "apps/web/src/shell/shell.test.ts",
      "tools/oxlint/test/affected.test.ts",
      "docs/testing.md",
      "package.json",
    ]),
  ).toEqual({
    fence: ["tools/oxlint/test/affected.test.ts"],
    tests: ["apps/web/src/shell/shell.test.ts", "packages/engine/test/rules.test.ts"],
  });
});
