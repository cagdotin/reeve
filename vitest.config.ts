import { NodeFileSystem } from "@effect/platform-node";
import { Effect, FileSystem } from "effect";
import { defineConfig } from "vitest/config";

import { oneTestRunAtATime } from "./scripts/slot.ts";

const scratchHomeInsteadOfTheRealBudget = await Effect.runPromise(
  FileSystem.FileSystem.use((fs) => fs.makeTempDirectory({ prefix: "reeve-vitest-home-" })).pipe(
    Effect.provide(NodeFileSystem.layer),
  ),
);

export const env = {
  REEVE_HOME: scratchHomeInsteadOfTheRealBudget,
  XDG_CONFIG_HOME: scratchHomeInsteadOfTheRealBudget,
};

export const include = [
  "packages/*/test/**/*.test.ts",
  "packages/ui/src/charts/**/*.test.ts",
  "apps/*/src/**/*.test.ts",
];

export const serverForPageTests = [`${import.meta.dirname}/packages/e2e/src/page-server.ts`];

const ENGINE = "packages/engine/test/**/*.test.ts";

const SERVED = "apps/web/src/**/*.served.test.ts";

const PROPERTIES = "packages/engine/test/properties/**";

const workersThatLeaveRoomForTheRestOfTheLaptop = 4;

export default defineConfig({
  test: {
    maxWorkers: workersThatLeaveRoomForTheRestOfTheLaptop,
    projects: [
      {
        test: {
          name: "engine",
          env,
          include: [ENGINE],
          exclude: [PROPERTIES],
          isolate: false,
          setupFiles: ["packages/engine/test/one-process.ts"],
        },
      },
      {
        test: {
          name: "unit",
          env,
          include: [
            ...include.filter((pattern) => !pattern.startsWith("packages/*")),
            "packages/!(engine)/test/**/*.test.ts",
          ],
          exclude: [SERVED],
        },
      },
      {
        test: {
          name: "served",
          env,
          include: [SERVED],
          isolate: false,
          globalSetup: serverForPageTests,
        },
      },
      {
        test: {
          name: "properties",
          env,
          include: [`${PROPERTIES}/*.test.ts`],
          // oxlint-disable-next-line landmines/no-flake-masking-timeout -- REEVE_PROPERTY_RUNS scales every property from 75 runs to thousands, which outlasts the 5 s default.
          testTimeout: 600_000,
        },
      },
    ].map((project) => ({ ...project, plugins: [oneTestRunAtATime()] })),
  },
});
