import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

RuleTester.describe = (name, run) => {
  describe(name, run);
};

RuleTester.it = (name, run) => {
  it(name, run);
};

const ruleSuites = [
  "../anti-slop/effect/rules/no-manual-tagged-type.test.ts",
  "../anti-slop/effect/rules/prefer-tagged-error-handling.test.ts",
  "../anti-slop/effect/rules/require-operation-span.test.ts",
  "../anti-slop/effect/rules/require-cause-when-narrowing.test.ts",
  "../anti-slop/rules/max-ternary-depth.test.ts",
  "../landmines/rules.test.ts",
  "./boundaries.cases.ts",
];

await Promise.all(ruleSuites.map((suite) => import(new URL(suite, import.meta.url).href)));
