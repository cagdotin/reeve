import { NodeServices } from "@effect/platform-node";
import { assert, expect, layer } from "@effect/vitest";
import { Deferred, Effect, FileSystem, Queue } from "effect";
import { fileURLToPath } from "node:url";
import { runBackend } from "./backend.ts";
import type { Problem } from "./backend.ts";

type Told =
  | { readonly kind: "server"; readonly url: string }
  | {
      readonly kind: "problem";
      readonly problem: Problem;
      readonly answer: (retry: boolean) => Effect.Effect<boolean>;
    };

const supervised = Effect.fnUntraced(function* supervised(binary: string) {
  const fs = yield* FileSystem.FileSystem;
  const home = yield* fs.makeTempDirectoryScoped({ prefix: "reeve-desktop-" });
  const window = yield* Queue.unbounded<Told>();
  const backend = yield* Effect.forkScoped(
    runBackend({
      home,
      port: 0,
      webDir: home,
      binary,
      script: fileURLToPath(new URL("server.ts", import.meta.url)),
      onServer: (url) => Queue.offer(window, { kind: "server", url }).pipe(Effect.asVoid),
      onProblem: Effect.fnUntraced(function* onProblem(problem) {
        const answered = yield* Deferred.make<boolean>();
        yield* Queue.offer(window, {
          kind: "problem",
          problem,
          answer: (retry) => Deferred.succeed(answered, retry),
        });
        return yield* Deferred.await(answered);
      }),
    }),
  );
  return { backend, home, told: Queue.take(window) };
});

layer(NodeServices.layer, { excludeTestServices: true })("the desktop app's server", (it) => {
  it.effect("says why there is no server when the child cannot be spawned", () =>
    Effect.gen(function* unspawnable() {
      const { told } = yield* supervised("/nowhere/reeve");
      const shown = yield* told;
      assert(shown.kind === "problem", "the window shows a problem");
      expect(shown.problem.title).toBe("The reeve server cannot be started");
      expect(shown.problem.detail).toContain("spawn /nowhere/reeve ENOENT");
    }),
  );
});
