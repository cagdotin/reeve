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

const ENGINE_TESTS = `${import.meta.dirname}/packages/engine/test`;

const TURNS_PURCHASES_ON_AND_OFF = "packages/engine/test/purchases-frozen.test.ts";

const findPurchasesFiles = Effect.gen(function* findPurchasesFiles() {
  const fs = yield* FileSystem.FileSystem;
  const names = yield* fs.readDirectory(ENGINE_TESTS, { recursive: true });
  const found: string[] = [];
  for (const name of names.filter((entry) => entry.endsWith(".test.ts"))) {
    if ((yield* fs.readFileString(`${ENGINE_TESTS}/${name}`)).includes("/purchases-on.ts")) {
      found.push(`packages/engine/test/${name}`);
    }
  }
  return found;
});

const purchasesFiles = await Effect.runPromise(
  findPurchasesFiles.pipe(Effect.provide(NodeFileSystem.layer)),
);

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
          exclude: [PROPERTIES, TURNS_PURCHASES_ON_AND_OFF, ...purchasesFiles],
          isolate: false,
          setupFiles: ["packages/engine/test/one-process.ts"],
        },
      },
      {
        test: {
          name: "engine-purchases",
          env,
          include: purchasesFiles,
          exclude: [PROPERTIES],
          isolate: false,
          setupFiles: ["packages/engine/test/one-process-purchases.ts"],
        },
      },
      {
        test: {
          name: "unit",
          env,
          include: [
            ...include.filter((pattern) => !pattern.startsWith("packages/*")),
            "packages/!(engine)/test/**/*.test.ts",
            TURNS_PURCHASES_ON_AND_OFF,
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
