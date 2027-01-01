import { NodeServices } from "@effect/platform-node";
import { expect, layer } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";

import { needsProperties, planFor, readGraph } from "../../../scripts/affected.ts";

const repository = Effect.gen(function* repository() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = path.resolve(import.meta.dirname, "../../..");
  const names: string[] = [];

  const walk = (directory: string): Effect.Effect<void, Effect.Error<ReturnType<typeof fs.stat>>> =>
    Effect.gen(function* walkDirectory() {
      for (const name of yield* fs.readDirectory(path.join(root, directory))) {
        const file = path.join(directory, name);

        if (name === "node_modules" || name === "dist" || name === "release") {
          continue;
        }

        if ((yield* fs.stat(path.join(root, file))).type === "Directory") {
          yield* walk(file);
        } else {
          names.push(file);
        }
      }
    });

  yield* walk("apps");
  yield* walk("packages");

  return yield* readGraph(root, names);
});

layer(NodeServices.layer)("what a change can break", (it) => {
  it.effect("reaches every package that uses the changed one, through others too", () =>
    Effect.gen(function* reachesDependents() {
      const graph = yield* repository;

      expect(planFor(graph, ["packages/server/src/index.ts"]).tests).toEqual(
        expect.arrayContaining(["packages/cli/", "apps/desktop/"]),
      );

      expect(planFor(graph, ["packages/contract/src/domain.ts"]).tests).toEqual(
        expect.arrayContaining([
          "apps/web/",
          "packages/cli/",
          "packages/contract/",
          "packages/engine/",
          "packages/mcp/",
        ]),
      );
    }),
  );

  it.effect("reaches a package that reads another's file by its path", () =>
    Effect.gen(function* reachesByPath() {
      const graph = yield* repository;

      expect(planFor(graph, ["packages/ui/src/styles.css"]).packages).toContain("apps/web");
      expect(planFor(graph, ["docs/technical/testing.md"]).tests).toContain("apps/web/");
    }),
  );

  it.effect("runs the pages' tests over a real server when what that server runs changed", () =>
    Effect.gen(function* servedTests() {
      const graph = yield* repository;

      for (const file of [
        "packages/engine/src/index.ts",
        "packages/server/src/index.ts",
        "packages/mcp/src/index.ts",
        "packages/e2e/src/page-server.ts",
      ]) {
        const { tests } = planFor(graph, [file]);

        expect(tests, file).toContain(".served.test.ts");
        expect(tests, file).not.toContain("apps/web/");
      }

      for (const file of [
        "packages/cli/src/main.ts",
        "packages/engine/test/rules.test.ts",
        "packages/e2e/test/pane.e2e.ts",
        "apps/web/src/main.ts",
      ]) {
        expect(planFor(graph, [file]).tests, file).not.toContain(".served.test.ts");
      }
    }),
  );

  it.effect("runs only the test file when nothing but a test changed", () =>
    Effect.gen(function* loneTest() {
      const file = "packages/engine/test/rules.test.ts";

      expect(planFor(yield* repository, [file]).tests).toEqual([file]);
    }),
  );

  it.effect("checks everything when it cannot tell what a file reaches", () =>
    Effect.gen(function* checksEverything() {
      const graph = yield* repository;

      for (const file of [
        "pnpm-lock.yaml",
        "tsconfig.json",
        "vitest.config.ts",
        "packages/engine/package.json",
        "tools/oxlint/fence/oxlint-plugin-no-comments.ts",
        "tools/oxlint/fence/postings-writes.ts",
        "scripts/affected.ts",
        "a-new-root-file.txt",
      ]) {
        expect(planFor(graph, [file]).full, file).toBe(true);
      }
    }),
  );

  it("asks for the property suite when the engine, the contract or the suite changed", () => {
    expect(needsProperties(["packages/engine/src/ledger/categories.ts"])).toBe(true);
    expect(needsProperties(["packages/contract/src/rules.ts"])).toBe(true);
    expect(needsProperties(["packages/engine/test/properties/steps.ts"])).toBe(true);
    expect(needsProperties(["packages/engine/test/fake-enable-banking.ts"])).toBe(true);
    expect(needsProperties(["apps/web/src/main.ts", "docs/technical/testing.md"])).toBe(false);
  });
});
