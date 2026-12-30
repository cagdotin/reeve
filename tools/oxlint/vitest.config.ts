import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    exclude: [
      "anti-slop/effect/rules/no-manual-tagged-type.test.ts",
      "anti-slop/effect/rules/prefer-tagged-error-handling.test.ts",
      "anti-slop/effect/rules/require-operation-span.test.ts",
      "anti-slop/effect/rules/require-cause-when-narrowing.test.ts",
      "anti-slop/rules/max-ternary-depth.test.ts",
      "landmines/rules.test.ts",
    ],
    include: ["test/**/*.test.ts", "anti-slop/**/*.test.ts"],
    name: "fence",
    root: import.meta.dirname,
  },
});
