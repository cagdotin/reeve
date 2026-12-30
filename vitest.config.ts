import { NodeFileSystem } from "@effect/platform-node";
import { Effect, FileSystem } from "effect";
import { defineConfig } from "vitest/config";

const scratchHomeInsteadOfTheRealBudget = await Effect.runPromise(
  FileSystem.FileSystem.use((fs) => fs.makeTempDirectory({ prefix: "reeve-vitest-home-" })).pipe(
    Effect.provide(NodeFileSystem.layer),
  ),
);

export default defineConfig({
  test: {
    include: [
      "packages/*/test/**/*.test.ts",
      "packages/ui-next/src/charts/**/*.test.ts",
      "apps/*/src/**/*.test.{ts,tsx}",
    ],
    env: {
      REEVE_HOME: scratchHomeInsteadOfTheRealBudget,
      XDG_CONFIG_HOME: scratchHomeInsteadOfTheRealBudget,
    },
  },
});
